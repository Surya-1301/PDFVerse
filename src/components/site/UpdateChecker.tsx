import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { Download, Sparkles, X } from "lucide-react";
import { isNative, openExternal } from "@/lib/native";

const REPO = "Surya-1301/PDFVerse";
const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const FALLBACK_RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
const DISMISSED_KEY = "pv-update-dismissed-tag";

type UpdateInfo = {
  tag: string;
  currentVersion: string;
  downloadUrl: string;
  notes: string;
};

function parseVersionParts(raw: string): number[] {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
}

function compareVersions(latest: string, current: string): number {
  const a = parseVersionParts(latest);
  const b = parseVersionParts(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

export function UpdateChecker() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    if (!isNative()) return;

    let cancelled = false;

    const checkForUpdate = async () => {
      try {
        const info = await App.getInfo();
        const currentVersion = info.version || "0.0.0";

        const response = await fetch(LATEST_RELEASE_URL, {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        });

        if (!response.ok || cancelled) return;

        const rel = (await response.json()) as {
          tag_name?: string;
          body?: string;
          html_url?: string;
          draft?: boolean;
          prerelease?: boolean;
          assets?: Array<{ name?: string; browser_download_url?: string }>;
        };

        if (!rel || rel.draft || rel.prerelease || !rel.tag_name) return;

        if (compareVersions(rel.tag_name, currentVersion) <= 0) return;

        try {
          if (localStorage.getItem(DISMISSED_KEY) === rel.tag_name) return;
        } catch {
          // Ignore storage errors.
        }

        const apkAsset = (rel.assets || []).find((a) =>
          /\.apk$/i.test(String(a.name || "")),
        );

        const notes = String(rel.body || "")
          .replace(/[#*`]/g, "")
          .trim()
          .slice(0, 180);

        if (!cancelled) {
          setUpdate({
            tag: rel.tag_name,
            currentVersion,
            downloadUrl:
              apkAsset?.browser_download_url ||
              rel.html_url ||
              FALLBACK_RELEASES_URL,
            notes,
          });
        }
      } catch {
        // Silent failure when offline or rate-limited.
      }
    };

    const timer = window.setTimeout(() => {
      void checkForUpdate();
    }, 2_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (!update) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, update.tag);
    } catch {
      // Ignore storage errors.
    }
    setUpdate(null);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border border-[var(--glass-border)] bg-slate-950/95 p-4 text-white shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/20 text-[var(--accent)]">
          <Sparkles className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-white">
                Update available: {update.tag}
              </p>
              <p className="text-xs text-slate-400">
                Installed: v{update.currentVersion.replace(/^v/i, "")}
              </p>
            </div>

            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss update notification"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {update.notes && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-300">
              {update.notes}
            </p>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void openExternal(update.downloadUrl);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" />
              Download APK
            </button>

            <button
              type="button"
              onClick={dismiss}
              className="rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
