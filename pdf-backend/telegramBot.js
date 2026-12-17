const os = require("os");
const fs = require("fs");
const { exec, execFile } = require("child_process");
const { promisify } = require("util");

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

const MAX_LOG_LINES = 200;
const TELEGRAM_MAX_MESSAGE = 3900;
const logBuffer = [];
let logHookInstalled = false;

function formatLogArgs(args) {
  return args
    .map((arg) => {
      if (typeof arg === "string") return arg;
      if (arg instanceof Error) return arg.stack || arg.message;
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    })
    .join(" ");
}

function pushLog(level, args) {
  const line = `[${new Date().toISOString()}] [${level}] ${formatLogArgs(args)}`;
  logBuffer.push(line);
  if (logBuffer.length > MAX_LOG_LINES) {
    logBuffer.splice(0, logBuffer.length - MAX_LOG_LINES);
  }
}

/**
 * Intercepts console output into an in-memory ring buffer so /logs works
 * inside Docker without needing host log file mounts.
 */
function installLogHook() {
  if (logHookInstalled) return;
  logHookInstalled = true;

  for (const [method, level] of [
    ["log", "INFO"],
    ["warn", "WARN"],
    ["error", "ERROR"],
  ]) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      pushLog(level, args);
      original(...args);
    };
  }
}

function getOwnerId() {
  const single = (process.env.TELEGRAM_OWNER_ID || "").trim();
  if (/^\d+$/.test(single)) return single;

  const list = (process.env.TELEGRAM_ALLOWED_USERS || "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => /^\d+$/.test(id));
  return list[0] || "";
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(1)} ${units[idx]}`;
}

function formatDuration(totalSeconds) {
  const s = Math.floor(totalSeconds);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (mins > 0 || hours > 0 || days > 0) parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(" ");
}

function truncateText(text, maxLen = TELEGRAM_MAX_MESSAGE) {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 20)}\n... (truncated)`;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function telegramCall(token, method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) {
    const err = new Error(data.description || `Telegram API error on ${method}`);
    err.errorCode = data.error_code;
    throw err;
  }
  return data.result;
}

function buildMenuKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "Health", callback_data: "cmd:health" },
        { text: "Stats", callback_data: "cmd:stats" },
        { text: "Logs", callback_data: "cmd:logs" },
      ],
      [
        { text: "Disk", callback_data: "cmd:df" },
        { text: "Processes", callback_data: "cmd:ps" },
        { text: "Routes", callback_data: "cmd:routes" },
      ],
      [{ text: "Restart Backend", callback_data: "cmd:restart_ask" }],
    ],
  };
}

async function buildHealthReport(port) {
  let localHealth = "unreachable";
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    const body = await res.json();
    localHealth = res.ok && body.ok ? "OK (200)" : `HTTP ${res.status}`;
  } catch (err) {
    localHealth = `Error: ${err.message}`;
  }

  const pythonBin = process.env.PYTHON_BIN || "/usr/bin/python3";
  const libreOfficeBin = process.env.LIBREOFFICE_BIN || "/usr/bin/soffice";

  const checks = [
    `Service: PDFVerse API`,
    `Local /health: ${localHealth}`,
    `Process uptime: ${formatDuration(process.uptime())}`,
    `Port: ${port}`,
    `Node: ${process.version}`,
    `GEMINI_API_KEY: ${process.env.GEMINI_API_KEY ? "configured" : "missing"}`,
    `CHAT_PDF_TOKEN_SECRET: ${process.env.CHAT_PDF_TOKEN_SECRET ? "configured" : "missing (using fallback)"}`,
    `Python bin: ${fs.existsSync(pythonBin) ? "present" : "missing"} (${pythonBin})`,
    `LibreOffice bin: ${fs.existsSync(libreOfficeBin) ? "present" : "missing"} (${libreOfficeBin})`,
    `Exec tool: ${process.env.TELEGRAM_ALLOW_EXEC === "false" ? "disabled" : "enabled (owner only)"}`,
  ];

  return `<b>Server Health</b>\n<pre>${escapeHtml(checks.join("\n"))}</pre>`;
}

async function buildStatsReport() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPct = ((usedMem / totalMem) * 100).toFixed(1);
  const procMem = process.memoryUsage();
  const loads = os.loadavg().map((n) => n.toFixed(2)).join(", ");

  let diskLine = "unavailable";
  try {
    const { stdout } = await execFileAsync("df", ["-h", "/"], { timeout: 3000 });
    const lines = stdout.trim().split("\n");
    diskLine = lines[1] || lines[0];
  } catch {
    // ignore if df fails
  }

  const lines = [
    `Host: ${os.hostname()} (${os.platform()} ${os.arch()})`,
    `Host uptime: ${formatDuration(os.uptime())}`,
    `Proc uptime: ${formatDuration(process.uptime())}`,
    `CPU cores: ${os.cpus().length}`,
    `Load avg (1/5/15m): ${loads}`,
    `System RAM: ${formatBytes(usedMem)} / ${formatBytes(totalMem)} (${memPct}%)`,
    `Node RSS: ${formatBytes(procMem.rss)} | Heap: ${formatBytes(procMem.heapUsed)}`,
    `Disk (/): ${diskLine}`,
  ];

  return `<b>Server Stats</b>\n<pre>${escapeHtml(lines.join("\n"))}</pre>`;
}

function buildLogsReport(count = 25) {
  const clamped = Math.min(Math.max(Number(count) || 25, 1), 80);
  const slice = logBuffer.slice(-clamped);
  const text = slice.length > 0 ? slice.join("\n") : "(no logs captured yet)";
  return `<b>Recent Logs (last ${slice.length})</b>\n<pre>${escapeHtml(truncateText(text))}</pre>`;
}

function buildRoutesReport(app) {
  const routes = (app?._router?.stack || [])
    .filter((layer) => layer.route && layer.route.path)
    .map((layer) => {
      const methods = Object.keys(layer.route.methods)
        .map((m) => m.toUpperCase())
        .join(",");
      return `${methods.padEnd(6)} ${layer.route.path}`;
    });

  const text = routes.length > 0 ? routes.join("\n") : "(no routes found)";
  return `<b>Registered Routes (${routes.length})</b>\n<pre>${escapeHtml(truncateText(text))}</pre>`;
}

async function runShellCommand(commandText) {
  try {
    const { stdout, stderr } = await execAsync(commandText, {
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      shell: "/bin/bash",
    });
    const combined =
      [stdout, stderr].filter(Boolean).join("\n").trim() || "(no output)";
    return { ok: true, output: combined };
  } catch (err) {
    const out =
      [err.stdout, err.stderr, err.message].filter(Boolean).join("\n").trim() ||
      "Command failed";
    return { ok: false, output: out };
  }
}

function startTelegramBot({ app, port }) {
  installLogHook();

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    console.log("[TelegramBot] Disabled (TELEGRAM_BOT_TOKEN not set).");
    return null;
  }

  const ownerId = getOwnerId();
  if (!ownerId) {
    console.warn(
      "[TelegramBot] TELEGRAM_OWNER_ID is not set — bot is locked and will ignore all users.",
    );
  } else {
    console.log(`[TelegramBot] Private mode enabled for owner ID ${ownerId}.`);
  }

  let stopped = false;
  let offset = 0;

  async function sendHtml(chatId, html, extra = {}) {
    return telegramCall(token, "sendMessage", {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...extra,
    });
  }

  async function handleCommand(chatId, userId, rawText) {
    const trimmed = (rawText || "").trim();
    const [rawCmd, ...rest] = trimmed.split(/\s+/);
    const cmd = rawCmd.split("@")[0].toLowerCase();
    const argText = rest.join(" ").trim();

    if (cmd === "/start" || cmd === "/menu" || cmd === "/help") {
      const helpLines = [
        `<b>PDFVerse Server Control</b>`,
        `Authorized user: <code>${userId}</code>`,
        ``,
        `<b>Commands:</b>`,
        `/health — API health &amp; binary/env status`,
        `/stats — CPU, RAM, disk &amp; uptime`,
        `/logs [n] — Recent server logs (default 25)`,
        `/df — Disk usage`,
        `/ps — Top running processes`,
        `/routes — Registered API routes`,
        `/restart — Restart pdfverse-api container`,
        process.env.TELEGRAM_ALLOW_EXEC === "false"
          ? `/exec — Disabled (TELEGRAM_ALLOW_EXEC=false)`
          : `/exec &lt;cmd&gt; (or send any text) — Run command on server`,
      ];
      await sendHtml(chatId, helpLines.join("\n"), {
        reply_markup: buildMenuKeyboard(),
      });
      return;
    }

    if (cmd === "/health") {
      await sendHtml(chatId, await buildHealthReport(port));
      return;
    }

    if (cmd === "/stats") {
      await sendHtml(chatId, await buildStatsReport());
      return;
    }

    if (cmd === "/logs") {
      await sendHtml(chatId, buildLogsReport(argText));
      return;
    }

    if (cmd === "/routes") {
      await sendHtml(chatId, buildRoutesReport(app));
      return;
    }

    if (cmd === "/df") {
      const result = await runShellCommand("df -h");
      await sendHtml(
        chatId,
        `<b>Disk Usage</b>\n<pre>${escapeHtml(truncateText(result.output))}</pre>`,
      );
      return;
    }

    if (cmd === "/ps") {
      const result = await runShellCommand(
        "ps -eo pid,ppid,%cpu,%mem,comm --sort=-%cpu | head -n 25",
      );
      await sendHtml(
        chatId,
        `<b>Processes</b>\n<pre>${escapeHtml(truncateText(result.output))}</pre>`,
      );
      return;
    }

    if (cmd === "/restart") {
      await sendHtml(chatId, "Confirm restarting <code>pdfverse-api</code>?", {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "Yes, restart now", callback_data: "cmd:restart_confirm" },
              { text: "Cancel", callback_data: "cmd:restart_cancel" },
            ],
          ],
        },
      });
      return;
    }

    if (cmd === "/exec" || cmd === "/sh") {
      if (process.env.TELEGRAM_ALLOW_EXEC === "false") {
        await sendHtml(
          chatId,
          "Shell execution is disabled (<code>TELEGRAM_ALLOW_EXEC=false</code>).",
        );
        return;
      }
      if (!argText) {
        await sendHtml(chatId, "Usage: <code>/exec &lt;command&gt;</code>");
        return;
      }
      const result = await runShellCommand(argText);
      const label = result.ok ? `$ ${argText}` : `Command failed: $ ${argText}`;
      await sendHtml(
        chatId,
        `<b>${escapeHtml(label)}</b>\n<pre>${escapeHtml(truncateText(result.output))}</pre>`,
      );
      return;
    }

    await sendHtml(
      chatId,
      `Unknown command. Use /menu to see available server controls.`,
    );
  }

  async function handleUpdate(update) {
    if (update.message) {
      const msg = update.message;
      const userId = String(msg.from?.id || "");
      const chatId = msg.chat?.id;
      const isPrivateChat = msg.chat?.type === "private";
      if (!chatId || !isPrivateChat) return;

      if (!ownerId || userId !== ownerId) {
        console.warn(
          `[TelegramBot] Ignored unauthorized access from user ${userId} (@${msg.from?.username || "unknown"})`,
        );
        return;
      }

      if (msg.text && msg.text.startsWith("/")) {
        await handleCommand(chatId, userId, msg.text);
      } else if (msg.text && msg.text.trim()) {
        if (process.env.TELEGRAM_ALLOW_EXEC === "false") {
          await sendHtml(chatId, "Send a command or use /menu.", {
            reply_markup: buildMenuKeyboard(),
          });
          return;
        }
        const cmdText = msg.text.trim();
        const result = await runShellCommand(cmdText);
        const label = result.ok ? `$ ${cmdText}` : `Command failed: $ ${cmdText}`;
        await sendHtml(
          chatId,
          `<b>${escapeHtml(label)}</b>\n<pre>${escapeHtml(truncateText(result.output))}</pre>`,
        );
      } else {
        await sendHtml(chatId, "Send a command or use /menu.", {
          reply_markup: buildMenuKeyboard(),
        });
      }
      return;
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const userId = String(cq.from?.id || "");
      const chatId = cq.message?.chat?.id;
      const isPrivateChat = cq.message?.chat?.type === "private";
      const data = cq.data || "";

      if (!isPrivateChat || !ownerId || userId !== ownerId) {
        await telegramCall(token, "answerCallbackQuery", {
          callback_query_id: cq.id,
        }).catch(() => {});
        return;
      }

      await telegramCall(token, "answerCallbackQuery", {
        callback_query_id: cq.id,
      });

      if (!chatId) return;

      if (data === "cmd:health") return handleCommand(chatId, userId, "/health");
      if (data === "cmd:stats") return handleCommand(chatId, userId, "/stats");
      if (data === "cmd:logs") return handleCommand(chatId, userId, "/logs");
      if (data === "cmd:df") return handleCommand(chatId, userId, "/df");
      if (data === "cmd:ps") return handleCommand(chatId, userId, "/ps");
      if (data === "cmd:routes") return handleCommand(chatId, userId, "/routes");
      if (data === "cmd:restart_ask") return handleCommand(chatId, userId, "/restart");
      if (data === "cmd:restart_cancel") {
        await sendHtml(chatId, "Restart cancelled.");
        return;
      }
      if (data === "cmd:restart_confirm") {
        await sendHtml(
          chatId,
          "Restarting <code>pdfverse-api</code> (Docker <code>--restart unless-stopped</code> will bring it back up)...",
        );
        setTimeout(() => process.exit(0), 500);
      }
    }
  }

  async function pollLoop() {
    while (!stopped) {
      try {
        const updates = await telegramCall(token, "getUpdates", {
          offset,
          timeout: 25,
          allowed_updates: ["message", "callback_query"],
        });

        for (const update of updates) {
          offset = update.update_id + 1;
          try {
            await handleUpdate(update);
          } catch (err) {
            console.error("[TelegramBot] Update handler error:", err.message);
          }
        }
      } catch (err) {
        if (stopped) break;
        if (err.errorCode === 409) {
          console.warn(
            "[TelegramBot] 409 Conflict: another bot instance is polling with the same token.",
          );
          await new Promise((r) => setTimeout(r, 10000));
        } else {
          console.error("[TelegramBot] Polling error:", err.message);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    }
  }

  pollLoop();

  return {
    stop() {
      stopped = true;
    },
  };
}

module.exports = {
  installLogHook,
  startTelegramBot,
};
