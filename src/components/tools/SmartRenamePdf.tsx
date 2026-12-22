import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
  Tag,
  Upload,
} from "lucide-react";
import { PDFDocument } from "@cantoo/pdf-lib";
import { downloadBlob } from "@/lib/native";
import { formatFileSize } from "@/lib/formatFileSize";
import { safelyReadFile } from "@/lib/pdf/toolkit";
import { extractPdfPagesText, postAiJson } from "@/lib/aiPdf";

type MetadataResult = {
  suggestedFilename: string;
  title: string;
  author: string;
  subject: string;
  keywords: string[];
  documentType: string;
  language: string;
  date: string;
  oneLineSummary: string;
  modelUsed?: string;
};

const inputClass =
  "w-full rounded-xl border border-[var(--glass-border)] bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20";

export function SmartRenamePdf() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  const [meta, setMeta] = useState<MetadataResult | null>(null);
  const [copiedName, setCopiedName] = useState(false);

  // Editable fields
  const [suggestedFilename, setSuggestedFilename] = useState("");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [subject, setSubject] = useState("");
  const [keywordsText, setKeywordsText] = useState("");

  const analyzeFile = async (selected: File | null) => {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") && selected.type !== "application/pdf") {
      setError("Please select a valid PDF file.");
      return;
    }

    setFile(selected);
    setError("");
    setMeta(null);
    setPageCount(0);

    try {
      setLoading(true);
      setStatusText("Reading document content…");
      const extracted = await extractPdfPagesText(selected, {
        maxPages: 12,
      });
      if (!extracted.fullText.trim()) {
        setError("No readable text found in this PDF. Try running OCR PDF first for scanned documents.");
        return;
      }
      setPageCount(extracted.pageCount);
      setStatusText("Analyzing title, metadata & filename with AI…");

      const data = await postAiJson<MetadataResult>("/api/chat-pdf/metadata", {
        text: extracted.fullText,
        filename: selected.name,
      });

      setMeta(data);
      setSuggestedFilename(data.suggestedFilename || "document");
      setTitle(data.title || "");
      setAuthor(data.author || "");
      setSubject(data.subject || "");
      setKeywordsText((data.keywords || []).join(", "));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze PDF metadata.",
      );
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const cleanFilename = (raw: string) =>
    String(raw || "")
      .trim()
      .replace(/\.pdf$/i, "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "") || "document";

  const handleCopyFilename = async () => {
    const finalName = `${cleanFilename(suggestedFilename)}.pdf`;
    try {
      await navigator.clipboard.writeText(finalName);
      setCopiedName(true);
      setTimeout(() => setCopiedName(false), 1800);
    } catch {
      // Ignore clipboard errors.
    }
  };

  const handleApplyAndDownload = async () => {
    if (!file) return;
    try {
      setLoading(true);
      setStatusText("Embedding metadata & preparing renamed PDF…");
      const safeFile = await safelyReadFile(file);
      const bytes = await safeFile.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });

      if (title.trim()) pdfDoc.setTitle(title.trim());
      if (author.trim()) pdfDoc.setAuthor(author.trim());
      if (subject.trim()) pdfDoc.setSubject(subject.trim());
      const kw = keywordsText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      if (kw.length) pdfDoc.setKeywords(kw);
      pdfDoc.setModificationDate(new Date());

      const outBytes = await pdfDoc.save();
      const blob = new Blob([outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer], {
        type: "application/pdf",
      });
      await downloadBlob(blob, `${cleanFilename(suggestedFilename)}.pdf`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not apply metadata to this PDF.",
      );
    } finally {
      setLoading(false);
      setStatusText("");
    }
  };

  const reset = () => {
    setFile(null);
    setMeta(null);
    setError("");
    setPageCount(0);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            analyzeFile(e.dataTransfer.files?.[0] || null);
          }}
          className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--glass-border)] bg-white/[0.02] px-6 py-14 text-center transition hover:border-[var(--accent)]/60 hover:bg-white/[0.04]"
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] transition group-hover:scale-105">
            <Tag className="h-7 w-7" />
          </div>
          <p className="text-base font-semibold text-white">
            Drop a PDF to auto-rename &amp; extract metadata
          </p>
          <p className="mt-1 text-sm text-slate-400">
            AI suggests a clean filename, title, author, subject, and keywords — then saves them into your PDF
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => analyzeFile(e.target.files?.[0] || null)}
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

      {loading && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          {statusText || "Analyzing…"}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {meta && (
        <div className="space-y-5 rounded-2xl border border-[var(--glass-border)] bg-slate-950/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            {meta.documentType && (
              <span className="rounded-full border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                {meta.documentType}
              </span>
            )}
            {meta.language && (
              <span className="rounded-full border border-[var(--glass-border)] bg-white/5 px-3 py-1 text-xs text-slate-300">
                {meta.language}
              </span>
            )}
            {meta.date && (
              <span className="rounded-full border border-[var(--glass-border)] bg-white/5 px-3 py-1 text-xs text-slate-300">
                {meta.date}
              </span>
            )}
          </div>

          {meta.oneLineSummary && (
            <p className="rounded-xl border border-[var(--glass-border)] bg-white/[0.02] px-4 py-3 text-sm text-slate-300">
              <Sparkles className="mr-1.5 inline h-4 w-4 text-[var(--accent)]" />
              {meta.oneLineSummary}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-medium text-slate-400 sm:col-span-2">
              Suggested clean filename
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={suggestedFilename}
                    onChange={(e) => setSuggestedFilename(e.target.value)}
                    className={`${inputClass} pr-12`}
                    placeholder="clean-document-name"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                    .pdf
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyFilename}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/5"
                >
                  {copiedName ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedName ? "Copied" : "Copy"}
                </button>
              </div>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-400">
              PDF Title
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
                placeholder="Document title"
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-400">
              Author
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className={inputClass}
                placeholder="Author or organization"
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-400 sm:col-span-2">
              Subject
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
                placeholder="Brief subject description"
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-400 sm:col-span-2">
              Keywords (comma-separated)
              <input
                type="text"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                className={inputClass}
                placeholder="keyword1, keyword2, keyword3"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={handleApplyAndDownload}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              Apply Metadata &amp; Download PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
