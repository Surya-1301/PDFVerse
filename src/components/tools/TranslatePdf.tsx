import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Languages,
  Loader2,
  RotateCcw,
  Upload,
} from "lucide-react";
import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { assetUrl, downloadBlob } from "@/lib/native";
import { formatFileSize } from "@/lib/formatFileSize";
import {
  AI_LANGUAGES,
  extractPdfPagesText,
  postAiJson,
  type ExtractedPdfPage,
} from "@/lib/aiPdf";

type TranslatedPage = {
  page: number;
  width: number;
  height: number;
  original: string;
  translated: string;
};

const MAX_TRANSLATE_PAGES = 30;

function wrapLines(text: string, maxWidth: number, fontSize: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  const paragraphs = String(text || "").replace(/\r\n/g, "\n").split("\n");

  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      let width = 0;
      try {
        width = measure(candidate);
      } catch {
        width = candidate.length * fontSize * 0.52;
      }
      if (width > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function needsDevanagariFont(lang: string) {
  return /hindi|marathi|nepali|sanskrit/i.test(lang);
}

async function buildTranslatedPdf(
  pages: TranslatedPage[],
  targetLanguage: string,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  let font;
  let useUnicodeFont = false;

  try {
    pdfDoc.registerFontkit(fontkit);
    const fontPath = needsDevanagariFont(targetLanguage)
      ? "/NotoSansDevanagari-Regular.ttf"
      : "/NotoSans-Regular.ttf";
    const resp = await fetch(assetUrl(fontPath));
    if (resp.ok) {
      const bytes = await resp.arrayBuffer();
      font = await pdfDoc.embedFont(bytes, { subset: true });
      useUnicodeFont = true;
    }
  } catch {
    // Fallback to StandardFonts.Helvetica below.
  }

  if (!font) {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  }

  const sanitizeForPdf = (s: string) => {
    if (useUnicodeFont) return s;
    return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
  };

  for (const p of pages) {
    const pageW = Math.max(300, p.width || 595.28);
    const pageH = Math.max(400, p.height || 841.89);
    const margin = 42;
    const usableW = pageW - margin * 2;
    const fontSize = 10.5;
    const lineHeight = 14.5;

    const lines = wrapLines(
      sanitizeForPdf(p.translated || p.original || ""),
      usableW,
      fontSize,
      (str) => font.widthOfTextAtSize(str, fontSize),
    );

    let currentPage = pdfDoc.addPage([pageW, pageH]);
    let y = pageH - margin;

    const drawHeader = (target: typeof currentPage, continued: boolean) => {
      try {
        target.drawText(
          `Page ${p.page}${continued ? " (cont.)" : ""} — ${targetLanguage}`,
          {
            x: margin,
            y: pageH - 24,
            size: 8,
            font,
            color: rgb(0.45, 0.5, 0.6),
          },
        );
      } catch {
        // Ignore header encoding failures.
      }
    };

    drawHeader(currentPage, false);

    for (const line of lines) {
      if (y < margin) {
        currentPage = pdfDoc.addPage([pageW, pageH]);
        y = pageH - margin;
        drawHeader(currentPage, true);
      }
      if (line) {
        try {
          currentPage.drawText(line, {
            x: margin,
            y,
            size: fontSize,
            font,
            color: rgb(0.08, 0.1, 0.14),
          });
        } catch {
          // Skip unencodable line gracefully.
        }
      }
      y -= lineHeight;
    }
  }

  return await pdfDoc.save();
}

export function TranslatePdf() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sourcePages, setSourcePages] = useState<ExtractedPdfPage[]>([]);
  const [totalPdfPages, setTotalPdfPages] = useState(0);
  const [sourceLanguage, setSourceLanguage] = useState("Auto-detect");
  const [targetLanguage, setTargetLanguage] = useState("Hindi");
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<TranslatedPage[]>([]);
  const [copied, setCopied] = useState(false);

  const handleFile = async (selected: File | null) => {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") && selected.type !== "application/pdf") {
      setError("Please select a valid PDF file.");
      return;
    }

    setFile(selected);
    setError("");
    setResults([]);
    setSourcePages([]);
    setTotalPdfPages(0);

    try {
      setLoading(true);
      setStatusText("Reading PDF pages…");
      const extracted = await extractPdfPagesText(selected, {
        maxPages: MAX_TRANSLATE_PAGES,
        onProgress: (done, total) =>
          setStatusText(`Extracting text (${done}/${total})…`),
      });
      if (!extracted.fullText.trim()) {
        setError("No readable text found in this PDF. Try running OCR PDF first for scanned files.");
        return;
      }
      setTotalPdfPages(extracted.pageCount);
      setSourcePages(extracted.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this PDF.");
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const runTranslate = async () => {
    if (!sourcePages.length) return;
    setError("");
    setResults([]);
    setLoading(true);
    setProgress({ done: 0, total: sourcePages.length });

    const translatedPages: TranslatedPage[] = [];
    try {
      for (let i = 0; i < sourcePages.length; i += 1) {
        const p = sourcePages[i];
        setStatusText(`Translating page ${p.page} of ${sourcePages.length}…`);
        if (!p.text.trim()) {
          translatedPages.push({
            page: p.page,
            width: p.width,
            height: p.height,
            original: "",
            translated: "",
          });
        } else {
          const res = await postAiJson<{ translatedText?: string }>(
            "/api/chat-pdf/translate",
            {
              text: p.text,
              targetLanguage,
              sourceLanguage,
            },
          );
          translatedPages.push({
            page: p.page,
            width: p.width,
            height: p.height,
            original: p.text,
            translated: String(res.translatedText || "").trim(),
          });
        }
        setProgress({ done: i + 1, total: sourcePages.length });
        setResults([...translatedPages]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Translation failed.");
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const getCombinedText = () =>
    results
      .map((p) => `--- Page ${p.page} ---\n${p.translated}`)
      .join("\n\n");

  const handleCopy = async () => {
    if (!results.length) return;
    try {
      await navigator.clipboard.writeText(getCombinedText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors.
    }
  };

  const handleDownloadTxt = async () => {
    if (!results.length || !file) return;
    const base = file.name.replace(/\.pdf$/i, "");
    const langSlug = targetLanguage.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const blob = new Blob([getCombinedText()], {
      type: "text/plain;charset=utf-8",
    });
    await downloadBlob(blob, `${base}-${langSlug}.txt`);
  };

  const handleDownloadPdf = async () => {
    if (!results.length || !file) return;
    try {
      setLoading(true);
      setStatusText("Building translated PDF…");
      const bytes = await buildTranslatedPdf(results, targetLanguage);
      const base = file.name.replace(/\.pdf$/i, "");
      const langSlug = targetLanguage.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: "application/pdf",
      });
      await downloadBlob(blob, `${base}-${langSlug}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build translated PDF.");
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const reset = () => {
    setFile(null);
    setSourcePages([]);
    setTotalPdfPages(0);
    setResults([]);
    setError("");
    setProgress({ done: 0, total: 0 });
    if (inputRef.current) inputRef.current.value = "";
  };

  const pct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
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
            <Languages className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold text-white">
            Drop a PDF to translate
          </p>
          <p className="mt-1 text-sm text-slate-400">
            Side-by-side preview + export as translated PDF or text (up to {MAX_TRANSLATE_PAGES} pages)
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
                {totalPdfPages
                  ? ` · ${sourcePages.length}${totalPdfPages > sourcePages.length ? ` of ${totalPdfPages}` : ""} page${sourcePages.length === 1 ? "" : "s"}`
                  : ""}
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

      {file && sourcePages.length > 0 && (
        <div className="grid gap-3 rounded-2xl border border-[var(--glass-border)] bg-white/[0.02] p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="space-y-1.5 text-xs font-medium text-slate-400">
            Source language
            <select
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
              className="w-full rounded-xl border border-[var(--glass-border)] bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-[var(--accent)]"
            >
              <option value="Auto-detect">Auto-detect</option>
              {AI_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs font-medium text-slate-400">
            Target language
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="w-full rounded-xl border border-[var(--glass-border)] bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-[var(--accent)]"
            >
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
            onClick={runTranslate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Languages className="h-4 w-4" />
            )}
            {loading ? "Translating…" : "Translate PDF"}
          </button>
        </div>
      )}

      {totalPdfPages > MAX_TRANSLATE_PAGES && (
        <p className="text-xs text-amber-300/90">
          This PDF has {totalPdfPages} pages. For fast, reliable translation, the first {MAX_TRANSLATE_PAGES} pages will be processed.
        </p>
      )}

      {loading && (
        <div className="space-y-2 rounded-xl border border-[var(--glass-border)] bg-white/[0.03] px-4 py-3">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
              {statusText || "Processing…"}
            </span>
            {progress.total > 0 && <span>{pct}%</span>}
          </div>
          {progress.total > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-white">
              Translated Preview ({results.length} page{results.length === 1 ? "" : "s"})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy text"}
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/5"
              >
                <Download className="h-3.5 w-3.5" />
                Download .txt
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {results.map((p) => (
              <div
                key={p.page}
                className="overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-slate-950/60"
              >
                <div className="border-b border-[var(--glass-border)] bg-white/[0.02] px-4 py-2 text-xs font-semibold text-slate-300">
                  Page {p.page}
                </div>
                <div className="grid divide-y divide-[var(--glass-border)] md:grid-cols-2 md:divide-x md:divide-y-0">
                  <div className="p-4">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Original
                    </p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-400">
                      {p.original || "(No text on this page)"}
                    </pre>
                  </div>
                  <div className="p-4">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      {targetLanguage}
                    </p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-100">
                      {p.translated || "(No text on this page)"}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
