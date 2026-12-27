import { useState, useRef, useEffect, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { pdfTools } from "@/lib/pdfTools";

const categoryLabels: Record<string, string> = {
  edit: "EDIT PDF",
  organize: "ORGANIZE PDF",
  convertToPdf: "CONVERT TO PDF",
  convertFromPdf: "CONVERT FROM PDF",
  security: "PDF SECURITY",
};

interface ToolSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ToolSearchModal({ open, onClose }: ToolSearchModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      // slight delay so the input is in the DOM
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // close on Escape or Android hardware back button
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onBack = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handler);
    window.addEventListener("pdfverse:android-back", onBack);
    return () => {
      window.removeEventListener("keydown", handler);
      window.removeEventListener("pdfverse:android-back", onBack);
    };
  }, [open, onClose]);

  // close on backdrop click
  const handleBackdrop = (e: React.MouseEvent) => {
    if (e.target === dialogRef.current) onClose();
  };

  const results = useMemo(() => {
    if (!query.trim()) return pdfTools;
    const q = query.toLowerCase();

    // Score matches by relevance so typed letters surface the
    // most appropriate tools first:
    //   0 → title starts with the query
    //   1 → title contains the query
    //   2 → description / category contains the query
    const scored = pdfTools
      .map((t) => {
        const title = t.title.toLowerCase();
        const description = t.description.toLowerCase();
        const category = t.category.toLowerCase();

        let score = -1;
        if (title.startsWith(q)) score = 0;
        else if (title.includes(q)) score = 1;
        else if (description.includes(q) || category.includes(q)) score = 2;

        return { tool: t, score };
      })
      .filter((entry) => entry.score !== -1)
      .sort((a, b) => a.score - b.score || a.tool.title.localeCompare(b.tool.title));

    return scored.map((entry) => entry.tool);
  }, [query]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      onClick={handleBackdrop}
      className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/45 pt-[12vh] backdrop-blur-md sm:pt-[16vh]"
    >
      <div
        className="apple-glass-elevated apple-pop-in relative mx-4 w-full max-w-lg overflow-hidden rounded-[22px]"
      >
        {/* Spotlight Search input */}
        <div
          className="flex items-center gap-3 border-b px-4 py-3.5"
          style={{ borderColor: "var(--glass-border)" }}
        >
          <Search size={18} className="shrink-0" style={{ color: "var(--accent)" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search PDF tools…"
            className="flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:opacity-50"
            style={{ color: "var(--text-1)" }}
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="apple-press search-clear-btn rounded-full p-1 transition-colors"
              aria-label="Clear search"
            >
              <X size={14} className="opacity-70" style={{ color: "var(--text-2)" }} />
            </button>
          )}
          <button
            onClick={onClose}
            className="apple-press rounded-lg border px-2 py-0.5 text-[11px] font-semibold"
            style={{
              borderColor: "var(--glass-border)",
              color: "var(--text-3)",
              background: "color-mix(in srgb, var(--text-1) 4%, transparent)",
            }}
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[52vh] overflow-y-auto overscroll-contain p-2">
          {results.length === 0 && (
            <p className="py-10 text-center text-sm" style={{ color: "var(--text-3)" }}>
              No tools match "<span className="font-medium" style={{ color: "var(--text-1)" }}>{query}</span>"
            </p>
          )}

          {results.map((tool) => {
            const Icon = tool.icon;
            const dest =
              tool.slug === "pdf-editor" ? "/pdf-editor" : `/pdf/${tool.slug}`;
            return (
              <Link
                key={tool.slug}
                to={dest}
                onClick={onClose}
                className="apple-press search-result-item flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition-colors"
                style={{ color: "var(--text-1)" }}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    background: "var(--accent-light)",
                  }}
                >
                  <Icon size={17} style={{ color: "var(--accent)" }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{tool.title}</span>
                  <span
                    className="block truncate text-xs"
                    style={{ color: "var(--text-2)" }}
                  >
                    {tool.description}
                  </span>
                </span>
                <span
                  className="hidden shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide sm:inline-block"
                  style={{
                    background: "var(--accent-light)",
                    color: "var(--accent)",
                  }}
                >
                  {categoryLabels[tool.category]}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
