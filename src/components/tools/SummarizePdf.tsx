import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ListChecks,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { downloadBlob } from "@/lib/native";
import { formatFileSize } from "@/lib/formatFileSize";
import { AI_LANGUAGES, extractPdfPagesText, postAiJson } from "@/lib/aiPdf";

type SummaryMode = "summary" | "actions" | "flashcards";

type Flashcard = {
  question: string;
  answer: string;
  topic: string;
};

type SummaryResponse = {
  mode: SummaryMode;
  markdown?: string;
  deckTitle?: string;
  flashcards?: Flashcard[];
  modelUsed?: string;
};

const MODES: Array<{
  id: SummaryMode;
  label: string;
  desc: string;
  icon: typeof Sparkles;
}> = [
  {
    id: "summary",
    label: "Key Takeaways",
    desc: "TL;DR, bullets & topics",
    icon: Sparkles,
  },
  {
    id: "actions",
    label: "Action Items",
    desc: "Tasks, owners & deadlines",
    icon: ListChecks,
  },
  {
    id: "flashcards",
    label: "Study Flashcards",
    desc: "Interactive Q&A deck",
    icon: FileText,
  },
];

function renderSimpleMarkdown(md: string) {
  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: Array<{ type: "h2" | "ul" | "p"; items?: string[]; text?: string }> = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length) {
      blocks.push({ type: "ul", items: listItems });
      listItems = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith("#")) {
      flushList();
      blocks.push({ type: "h2", text: line.replace(/^#+\s*/, "") });
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/) || line.match(/^\d+\.\s+(.*)$/);
    if (bullet) {
      listItems.push(bullet[1]);
      continue;
    }
    flushList();
    blocks.push({ type: "p", text: line });
  }
  flushList();

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <span key={i}>{part}</span>
      ),
    );
  };

  return (
    <div className="space-y-4 text-sm leading-relaxed text-slate-300">
      {blocks.map((block, idx) => {
        if (block.type === "h2") {
          return (
            <h3
              key={idx}
              className="pt-2 text-base font-bold text-white first:pt-0"
            >
              {block.text}
            </h3>
          );
        }
        if (block.type === "ul" && block.items) {
          return (
            <ul key={idx} className="space-y-2 pl-5 list-disc marker:text-[var(--accent)]">
              {block.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        return <p key={idx}>{renderInline(block.text || "")}</p>;
      })}
    </div>
  );
}

export function SummarizePdf() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [extractedText, setExtractedText] = useState("");
  const [mode, setMode] = useState<SummaryMode>("summary");
  const [language, setLanguage] = useState("Auto");
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<SummaryResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Flashcard state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const handleFile = async (selected: File | null) => {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") && selected.type !== "application/pdf") {
      setError("Please select a valid PDF file.");
      return;
    }
    setFile(selected);
    setError("");
    setResult(null);
    setExtractedText("");
    setPageCount(0);
    setCardIndex(0);
    setFlipped(false);

    try {
      setStatusText("Reading PDF pages…");
      setLoading(true);
      const extracted = await extractPdfPagesText(selected, {
        maxPages: 120,
        onProgress: (done, total) => setStatusText(`Extracting text (${done}/${total})…`),
      });
      if (!extracted.fullText.trim()) {
        setError("No readable text found in this PDF. Try running OCR PDF first for scanned documents.");
        return;
      }
      setPageCount(extracted.pageCount);
      setExtractedText(extracted.fullText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this PDF.");
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const runSummarize = async (selectedMode: SummaryMode = mode) => {
    if (!file || !extractedText.trim()) return;
    setMode(selectedMode);
    setError("");
    setLoading(true);
    setStatusText(
      selectedMode === "flashcards"
        ? "Generating study flashcards…"
        : selectedMode === "actions"
          ? "Extracting action items…"
          : "Summarizing key takeaways…",
    );

    try {
      const data = await postAiJson<SummaryResponse>("/api/chat-pdf/summarize", {
        text: extractedText,
        mode: selectedMode,
        filename: file.name,
        language,
      });
      setResult(data);
      setCardIndex(0);
      setFlipped(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to summarize PDF.");
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const getPlainOutput = () => {
    if (!result) return "";
    if (result.mode === "flashcards" && result.flashcards?.length) {
      return [
        `# ${result.deckTitle || file?.name || "Flashcards"}`,
        "",
        ...result.flashcards.map(
          (c, i) => `Q${i + 1} (${c.topic}): ${c.question}\nA${i + 1}: ${c.answer}`,
        ),
      ].join("\n\n");
    }
    return result.markdown || "";
  };

  const handleCopy = async () => {
    const text = getPlainOutput();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const handleDownload = async () => {
    const text = getPlainOutput();
    if (!text || !file) return;
    const base = file.name.replace(/\.pdf$/i, "");
    const suffix =
      result?.mode === "flashcards"
        ? "flashcards"
        : result?.mode === "actions"
          ? "action-items"
          : "summary";
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    await downloadBlob(blob, `${base}-${suffix}.md`);
  };

  const reset = () => {
    setFile(null);
    setExtractedText("");
    setPageCount(0);
    setResult(null);
    setError("");
    setCardIndex(0);
    setFlipped(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const activeCard =
    result?.mode === "flashcards" && result.flashcards?.length
      ? result.flashcards[cardIndex]
      : null;

  return (
    <div className="space-y-6">
      {/* Upload */}
      {!file ? (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFile(e.dataTransfer.files?.[0] || null);
          }}
          className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--glass-border)] bg-white/[0.02] px-6 py-14 text-center transition hover:border-[var(--accent)]/60 hover:bg-white/[0.04]"
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] transition group-hover:scale-105">
            <Upload className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold text-white">
            Drop a PDF to summarize
          </p>
          <p className="mt-1 text-sm text-slate-400">
            One-click key takeaways, action items, or interactive study flashcards
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] || null)}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--glass-border)] bg-white/[0.03] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {file.name}
              </p>
              <p className="text-xs text-slate-400">
                {formatFileSize(file.size)}
                {pageCount ? ` · ${pageCount} page${pageCount === 1 ? "" : "s"}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Change PDF
          </button>
        </div>
      )}

      {/* Mode & Language Controls */}
      {file && extractedText && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {MODES.map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)]/10 text-white"
                      : "border-[var(--glass-border)] bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? "bg-[var(--accent)]/20 text-[var(--accent)]"
                        : "bg-white/5 text-slate-400"
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{item.label}</p>
                    <p className="text-xs text-slate-400">{item.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Output language
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-xl border border-[var(--glass-border)] bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-[var(--accent)]"
              >
                <option value="Auto">Same as document</option>
                {AI_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => runSummarize(mode)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {loading ? statusText || "Working…" : "Generate with AI"}
            </button>
          </div>
        </div>
      )}

      {/* Loading banner when reading file */}
      {loading && !extractedText && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          {statusText || "Reading PDF…"}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Result */}
      {result && (
        <div className="rounded-2xl border border-[var(--glass-border)] bg-slate-950/60 p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3">
            <div>
              <h3 className="text-base font-bold text-white">
                {result.mode === "flashcards"
                  ? result.deckTitle || "Study Flashcards"
                  : result.mode === "actions"
                    ? "Action Items & Decisions"
                    : "Summary & Key Takeaways"}
              </h3>
              {result.modelUsed && (
                <p className="text-xs text-slate-400">
                  Generated by {result.modelUsed}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/5"
              >
                <Download className="h-3.5 w-3.5" />
                Download .md
              </button>
            </div>
          </div>

          {result.mode === "flashcards" && activeCard && result.flashcards ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="flex min-h-[12rem] w-full flex-col items-center justify-center rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/5 px-6 py-8 text-center transition hover:bg-[var(--accent)]/10"
              >
                <span className="mb-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  {flipped ? "Answer" : activeCard.topic}
                </span>
                <p className="max-w-xl text-base font-medium leading-relaxed text-white sm:text-lg">
                  {flipped ? activeCard.answer : activeCard.question}
                </p>
                <span className="mt-4 text-xs text-slate-400">
                  Click card to show {flipped ? "question" : "answer"}
                </span>
              </button>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={cardIndex === 0}
                  onClick={() => {
                    setCardIndex((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--glass-border)] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>
                <span className="text-xs font-medium text-slate-400">
                  Card {cardIndex + 1} of {result.flashcards.length}
                </span>
                <button
                  type="button"
                  disabled={cardIndex >= result.flashcards.length - 1}
                  onClick={() => {
                    setCardIndex((i) =>
                      Math.min(result.flashcards!.length - 1, i + 1),
                    );
                    setFlipped(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--glass-border)] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            renderSimpleMarkdown(result.markdown || "")
          )}
        </div>
      )}
    </div>
  );
}
