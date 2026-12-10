
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {FilePlus2, MessageCircle, Upload,} from "lucide-react";
import { Container } from "@/components/site/Container";
import { categoryTabs, pdfTools, type Category } from "@/lib/pdfTools";
import {
  createBlankPdfFile,
  storePdfForEditor,
} from "@/lib/pdfEditorLaunch";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      {
        title: "PDFVerse — Free Online PDF Editor & PDF Tools",
      },
      {
        name: "description",
        content:
          "Merge, split, compress, sign, protect, convert, organize and repair PDF files in one clean workspace. Free, fast and browser based.",
      },
      {
        property: "og:title",
        content: "PDFVerse — Free Online PDF Editor & PDF Tools",
      },
      {
        property: "og:description",
        content:
          "All your PDF tools in one place: edit PDF text, merge, split, compress, convert, sign and protect PDFs online.",
      },
      {
        property: "og:type",
        content: "website",
      },
      {
        name: "twitter:card",
        content: "summary_large_image",
      },
    ],
    links: [{ rel: "canonical", href: "https://pdfverse.site/" }],
  }),
  component: Home,
});

const categoryStyles: Record<
  Exclude<Category, "all">,
  React.CSSProperties
> = {
  edit: {
    background: "var(--accent-light)",
    color: "var(--accent)",
  },

  organize: {
    background: "var(--accent-light)",
    color: "var(--accent)",
  },

  convertToPdf: {
    background: "var(--accent-light)",
    color: "var(--accent)",
  },

  convertFromPdf: {
    background: "var(--accent-light)",
    color: "var(--accent)",
  },

  security: {
    background: "var(--accent-light)",
    color: "var(--accent)",
  },
};

function Home() {
  const [activeCategory, setActiveCategory] =
    useState<Category>("all");

  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const returnCategory = params.get("returnCategory");

    const validCategories: Category[] = [
      "all",
      "edit",
      "organize",
      "convertToPdf",
      "convertFromPdf",
      "security",
    ];

    const isValidCategory =
      returnCategory &&
      validCategories.includes(returnCategory as Category);

    if (isValidCategory) {
      setActiveCategory(returnCategory as Category);
    }

    if (window.location.hash === "#pdf-tools" || isValidCategory) {
      window.history.replaceState(null, "", "/");
    }

    if (isValidCategory) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.getElementById("pdf-tools")?.scrollIntoView({
            behavior: "auto",
            block: "start",
          });
        });
      });
    }
  }, []);

  const visibleTools = useMemo(() => {
    if (activeCategory === "all") {
      return pdfTools;
    }

    return pdfTools.filter(
      (tool) => tool.category === activeCategory,
    );
  }, [activeCategory]);

  async function onPick(file: File | undefined) {
    if (!file) return;

    await storePdfForEditor(file);
    navigate({ to: "/pdf-editor" });
  }

  async function onBlank() {
    await storePdfForEditor(await createBlankPdfFile());
    navigate({ to: "/pdf-editor" });
  }

  return (
    <section className="relative min-h-screen overflow-hidden bg-bg-base">
      {/* Ambient Apple aurora glows */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 -z-0 h-96 w-[34rem] -translate-x-1/2 rounded-full opacity-55 blur-3xl"
        style={{ background: "var(--accent-glow)" }}
        aria-hidden="true"
      />

      <div
        className="pointer-events-none absolute right-[-4rem] top-28 -z-0 h-80 w-80 rounded-full opacity-60 blur-3xl"
        style={{ background: "var(--accent-light)" }}
        aria-hidden="true"
      />

      <Container className="relative py-6 sm:py-16">
        {/* =====================================================
            MAIN PAGE HEADER
            ===================================================== */}
        <div className="apple-fade-up mx-auto max-w-4xl text-center">
          <p
            className="apple-glass-subtle mx-auto mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium"
            style={{
              borderColor: "color-mix(in srgb, var(--accent) 28%, var(--glass-border))",
              background: "var(--accent-light)",
              color: "var(--text-1)",
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: "var(--accent)" }}
              aria-hidden="true"
            />
            Fast, free PDF tools
          </p>

          <h1
            className="text-5xl font-bold tracking-[-0.03em] sm:text-7xl"
            style={{ color: "var(--text-1)" }}
          >
            PDF Editor Tools
          </h1>

          <p
            className="mx-auto mt-6 max-w-3xl text-lg leading-8 sm:text-xl sm:leading-9"
            style={{ color: "var(--text-2)" }}
          >
            Merge, split, compress, sign, protect, convert,
            organize, and repair PDF files in one clean workspace.
          </p>
        </div>

        {/* =====================================================
            ONLINE PDF EDITOR
            ===================================================== */}
        <div className="apple-fade-up mx-auto mt-10 max-w-5xl">
          <div className="apple-glass-elevated relative overflow-hidden rounded-[28px]">
            <div className="px-5 pt-8 text-center sm:px-8 sm:pt-10">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <h2
                  className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl"
                  style={{ color: "var(--text-1)" }}
                >
                  Online PDF Editor
                </h2>

                <span
                  aria-label="Beta version"
                  className="inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{
                    borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)",
                    background: "var(--accent-light)",
                    color: "var(--accent)",
                  }}
                >
                  BETA
                </span>
              </div>

              <p
                className="mx-auto mt-3 max-w-2xl text-base leading-7 sm:text-lg"
                style={{ color: "var(--text-2)" }}
              >
                Edit PDF files for free. Add text, images,
                shapes, signatures, and highlights.
              </p>
            </div>

            <div className="flex flex-col items-center px-5 pb-8 pt-5 sm:px-8 sm:pb-10 sm:pt-6">
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onClick={(e) => {
                  (e.target as HTMLInputElement).value = "";
                }}
                onChange={(event) =>
                  void onPick(event.target.files?.[0])
                }
              />

              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                aria-label="Upload a PDF to edit it online"
                className="apple-btn-primary inline-flex min-w-[280px] items-center justify-center gap-3.5 rounded-2xl px-7 py-3.5 text-lg font-semibold"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: "color-mix(in srgb, var(--primary-foreground) 18%, transparent)" }}
                  aria-hidden="true"
                >
                  <Upload className="h-5 w-5" />
                </span>

                <span>Upload PDF to edit</span>
              </button>

              <button
                type="button"
                onClick={onBlank}
                className="apple-press mt-5 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2"
                style={{ color: "var(--text-2)" }}
              >
                <FilePlus2
                  className="h-4 w-4"
                  aria-hidden="true"
                />

                <span>
                  or start with a blank document
                </span>
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 border-t px-5 py-4 text-xs font-medium sm:text-sm"
              style={{
                borderColor: "var(--glass-border)",
                background: "color-mix(in srgb, var(--surface) 25%, transparent)",
                color: "var(--text-2)",
              }}
            >
              <span>✓ Edit existing text</span>
              <span>✓ Add text &amp; images</span>
              <span>✓ Sign &amp; annotate</span>
              <span>✓ Download edited PDF</span>
            </div>
          </div>
        </div>

        {/* =====================================================
            PDF TOOLS
            ===================================================== */}
        <div
          id="pdf-tools"
          className="mx-auto mt-12 max-w-6xl scroll-mt-20"
        >
          {/* ===================================================
              APPLE SEGMENTED CATEGORY FILTER BAR
              =================================================== */}
          <div className="flex justify-center pb-2 sm:justify-start sm:overflow-x-auto sm:[-ms-overflow-style:none] sm:[scrollbar-width:none] sm:[&::-webkit-scrollbar]:hidden xl:justify-center">
            <div
              className="apple-glass-subtle grid w-full grid-cols-3 items-center gap-1.5 rounded-2xl p-1.5 sm:inline-flex sm:w-max sm:shrink-0 sm:flex-nowrap sm:rounded-full"
              role="group"
              aria-label="Filter PDF tools by category"
            >
              {categoryTabs.map((tab) => {
                const isActive = activeCategory === tab.id;
                const mobileLabel =
                  tab.id === "organize"
                    ? "ORGANIZE"
                    : tab.id === "convertToPdf"
                      ? "TO PDF"
                      : tab.id === "convertFromPdf"
                        ? "FROM PDF"
                        : tab.id === "security"
                          ? "SECURITY"
                          : tab.label;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    aria-pressed={isActive}
                    className={`apple-press flex min-w-0 items-center justify-center whitespace-nowrap rounded-xl px-2 py-2 text-center text-[11px] font-semibold tracking-[0.04em] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:shrink-0 sm:rounded-full sm:px-5 sm:py-2.5 sm:text-sm sm:tracking-[0.06em] ${
                      isActive ? "apple-btn-primary" : "hover:bg-white/[0.06]"
                    }`}
                    style={
                      isActive
                        ? undefined
                        : { color: "var(--text-2)" }
                    }
                  >
                    <span className="sm:hidden">{mobileLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p
            className="tabular-nums mt-5 text-left text-sm font-medium"
            style={{ color: "var(--text-3)" }}
            aria-live="polite"
            aria-atomic="true"
          >
            {visibleTools.length}{" "}
            {visibleTools.length === 1
              ? "PDF tool shown"
              : "PDF tools shown"}
          </p>

          <div className="mt-5 hidden grid-flow-row items-stretch gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {visibleTools.map((tool) => {
              const Icon = tool.icon;

              const style =
                categoryStyles[tool.category];

              return (
                <a
                  key={tool.slug}
                  href={tool.slug === "pdf-editor" ? "/pdf-editor" : `/pdf/${tool.slug}`}
                  onClick={() => {
                    try {
                      sessionStorage.setItem("returnCategory", activeCategory);
                    } catch {
                      // Ignore storage errors
                    }
                  }}
                  aria-label={`${tool.title}: ${tool.description}`}
                  className="apple-card group flex h-full min-w-0 self-stretch flex-col rounded-[22px] p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
                >
                  {/* Apple-style tinted icon squircle */}
                  <div
                    className="mb-3.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] transition-transform duration-300 ease-[var(--ease-spring)] group-hover:scale-105"
                    style={{
                      ...style,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18)",
                    }}
                    aria-hidden="true"
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <h2
                    className="h-6 shrink-0 overflow-hidden text-ellipsis whitespace-nowrap text-base font-semibold leading-6 tracking-tight"
                    style={{ color: "var(--text-1)" }}
                    title={tool.title}
                  >
                    {tool.title}
                  </h2>

                  <p
                    className="mt-1.5 overflow-hidden text-sm leading-5 line-clamp-3"
                    style={{ color: "var(--text-2)" }}
                    title={tool.description}
                  >
                    {tool.description}
                  </p>
                </a>
              );
            })}
          </div>

          {/* =====================================================
              MOBILE TOOL LIST
              ===================================================== */}
          <div className="mt-5 grid gap-3 sm:hidden">
            {visibleTools.map((tool) => {
              const Icon = tool.icon;

              const style =
                categoryStyles[tool.category];

              return (
                <a
                  key={`${tool.slug}-mobile`}
                  href={tool.slug === "pdf-editor" ? "/pdf-editor" : `/pdf/${tool.slug}`}
                  onClick={() => {
                    try {
                      sessionStorage.setItem("returnCategory", activeCategory);
                    } catch {
                      // Ignore storage errors
                    }
                  }}
                  aria-label={`${tool.title}: ${tool.description}`}
                  className="apple-card group flex w-full min-w-0 items-center gap-3.5 rounded-[18px] p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
                >
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] transition-transform duration-300 group-hover:scale-105"
                    style={{
                      ...style,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18)",
                    }}
                    aria-hidden="true"
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 flex-1 pr-1">
                    <h2
                      className="truncate text-[15px] font-semibold leading-5 tracking-tight"
                      style={{ color: "var(--text-1)" }}
                    >
                      {tool.title}
                    </h2>

                    <p
                      className="mt-0.5 line-clamp-2 text-[12px] leading-4"
                      style={{ color: "var(--text-2)" }}
                      title={tool.description}
                    >
                      {tool.description}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>

        {/* Floating AI Chat */}
        <a
          href="/pdf/chat-with-pdf"
          aria-label="Open PDFVerse AI chat"
          title="Open PDFVerse AI chat"
          className="home-chat-btn apple-press fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full backdrop-blur-xl transition-transform hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 sm:bottom-6 sm:right-6"
        >
          <MessageCircle
            className="h-6 w-6"
            aria-hidden="true"
          />
        </a>
      </Container>
    </section>
  );
}
