import {
  createFileRoute,
  notFound,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { useRef } from "react";

import {
  ArrowLeft,
  Crop,
  Download,
  FilePlus2,
  FileText,
  Upload,
} from "lucide-react";

import { ToolRunner } from "@/components/tools/ToolRunner";
import { ChatWithPdf } from "@/components/tools/ChatWithPdf";
import { SummarizePdf } from "@/components/tools/SummarizePdf";
import { TranslatePdf } from "@/components/tools/TranslatePdf";
import { SmartRenamePdf } from "@/components/tools/SmartRenamePdf";
import { ComparePdf } from "@/components/tools/ComparePdf";
import { ToolFAQ } from "@/components/tools/ToolFAQ";
import { HowToUse } from "@/components/site/HowToUse";
import { Container } from "@/components/site/Container";
import { RelatedTools } from "@/components/tools/RelatedTools";

import {
  findTool,
  slugAliases,
} from "@/lib/pdfTools";

import { getToolFaqs } from "@/lib/toolFaqs";

import {
  createBlankPdfFile,
  storePdfForEditor,
} from "@/lib/pdfEditorLaunch";

export const Route = createFileRoute("/pdf/$slug")({
  loader: ({ params }) => {
    const alias = slugAliases[params.slug];

    if (alias) {
      throw redirect({
        to: "/pdf/$slug",
        params: {
          slug: alias,
        },
      });
    }

    const tool = findTool(params.slug);

    if (!tool) {
      throw notFound();
    }

    return {
      title: tool.title,
      description: tool.description,
      slug: tool.slug,
    };
  },

  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          {
            title: "PDF tool unavailable — PDFVerse",
          },
          {
            name: "robots",
            content: "noindex",
          },
        ],
      };
    }

    const title =
      `${loaderData.title} Online — Free PDF Tool | PDFVerse`;
    const url =
      `https://pdfverse.site/pdf/${loaderData.slug}`;
    const image =
      "https://pdfverse.site/og-image.png";

    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: title,
      url,
      description: loaderData.description,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Web",
      browserRequirements: "Requires JavaScript",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      publisher: {
        "@type": "Organization",
        name: "PDFVerse",
        url: "https://pdfverse.site",
        logo: {
          "@type": "ImageObject",
          url: image,
        },
      },
    };

    const breadcrumbJsonLd = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://pdfverse.site/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: loaderData.title,
          item: url,
        },
      ],
    };

    const faqs = getToolFaqs(loaderData.slug);

    const faqJsonLd = faqs.length
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: faq.answer,
            },
          })),
        }
      : null;

    return {
      meta: [
        {
          title,
        },
        {
          name: "description",
          content: loaderData.description,
        },
        {
          property: "og:title",
          content: title,
        },
        {
          property: "og:description",
          content: loaderData.description,
        },
        {
          property: "og:type",
          content: "website",
        },
        {
          property: "og:url",
          content: url,
        },
        {
          property: "og:image",
          content: image,
        },
        {
          name: "twitter:card",
          content: "summary_large_image",
        },
        {
          name: "twitter:title",
          content: title,
        },
        {
          name: "twitter:description",
          content: loaderData.description,
        },
        {
          name: "twitter:image",
          content: image,
        },
      ],
      links: [
        { rel: "canonical", href: url },
        { rel: "alternate", hrefLang: "en", href: url },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(jsonLd),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify(breadcrumbJsonLd),
        },
        ...(faqJsonLd
          ? [
              {
                type: "application/ld+json",
                children: JSON.stringify(faqJsonLd),
              },
            ]
          : []),
      ],
    };
  },

  component: PdfToolPage,
});

function PdfToolPage() {
  const {
    title,
    description,
    slug,
  } = Route.useLoaderData();

  const inputRef =
    useRef<HTMLInputElement>(null);

  const navigate = useNavigate();

  const isEditor =
    slug === "pdf-editor";

  const faqs = getToolFaqs(slug);

  const isChatWithPdf =
    slug === "chat-with-pdf";

  const isSummarize =
    slug === "summarize-pdf";

  const isTranslate =
    slug === "translate-pdf";

  const isSmartRename =
    slug === "smart-rename-pdf";

  const isCompare =
    slug === "compare";

  const backCategory =
    slug === "jpg-to-pdf" ||
    slug === "word-to-pdf" ||
    slug === "powerpoint-to-pdf" ||
    slug === "excel-to-pdf" ||
    slug === "html-to-pdf"
      ? "convertToPdf"
      : slug === "pdf-to-jpg" ||
        slug === "pdf-to-word" ||
        slug === "pdf-to-text" ||
        slug === "pdf-to-powerpoint" ||
        slug === "pdf-to-excel"
        ? "convertFromPdf"
        : slug === "protect" ||
          slug === "unlock" ||
          slug === "redact" ||
          slug === "batch-protect" ||
          slug === "batch-unlock"
          ? "security"
          : slug === "merge" ||
            slug === "split" ||
            slug === "remove-pages" ||
            slug === "extract-pages" ||
            slug === "organize" ||
            slug === "add-pages" ||
            slug === "compare" ||
            slug === "ocr" ||
            slug === "rotate" ||
            slug === "add-page-numbers"
            ? "organize"
            : "edit";

  // Preserve the category that was active when this tool was opened.
  // The home route consumes this value immediately, so refreshing the
  // main page afterwards starts from ALL.
  const toolsBackHref = (() => {
    if (typeof window === "undefined") {
      return "/";
    }

    let returnCategory = new URLSearchParams(
      window.location.search,
    ).get("returnCategory");

    if (!returnCategory) {
      try {
        returnCategory = sessionStorage.getItem(
          "pdfverse:return-category",
        );
      } catch {
        // Ignore storage failures.
      }
    }

    const validCategories = new Set([
      "all",
      "edit",
      "organize",
      "convertToPdf",
      "convertFromPdf",
      "security",
    ]);

    if (returnCategory && validCategories.has(returnCategory)) {
      return "/";
    }

    // Direct visits/bookmarks fall back to the tool's normal category.
    return "/";
  })();

  return (
    <section className="pdfverse-exact-reference relative min-h-screen overflow-hidden bg-bg-base">
      {/* Ambient Apple aurora glow */}
      <div className="pointer-events-none absolute left-1/2 top-0 -z-0 h-80 w-96 -translate-x-1/2 rounded-full opacity-55 blur-3xl" style={{ background: 'var(--accent-glow)' }} />

      <Container className="relative py-12 sm:py-16">

        {/* =========================================================
            PAGE HEADER
        ========================================================== */}
        <div className="apple-fade-up mx-auto max-w-4xl text-center">
          <h1 className="text-3xl font-bold tracking-[-0.025em] sm:text-5xl" style={{ color: 'var(--text-1)' }}>
            {title}
          </h1>

          <p className="mx-auto mt-4 max-w-3xl text-base leading-7 sm:text-lg" style={{ color: 'var(--text-2)' }}>
            {description}
          </p>
        </div>

        {/* =========================================================
            TOOL AREA
        ========================================================== */}
        <div className="mx-auto mt-8 max-w-6xl">

          {/* Back button */}
          <a
            href={toolsBackHref}
            className="apple-press apple-btn-secondary mb-6 inline-flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to tools
          </a>

          {/* =======================================================
              CHAT WITH PDF
          ======================================================== */}
          {isChatWithPdf ? (
            <ChatWithPdf />

          /* =======================================================
             SUMMARIZE PDF
          ======================================================== */
          ) : isSummarize ? (
            <SummarizePdf />

          /* =======================================================
             TRANSLATE PDF
          ======================================================== */
          ) : isTranslate ? (
            <TranslatePdf />

          /* =======================================================
             SMART RENAME & METADATA
          ======================================================== */
          ) : isSmartRename ? (
            <SmartRenamePdf />

          /* =======================================================
             COMPARE PDF
          ======================================================== */
          ) : isCompare ? (
            <ComparePdf />

          /* =======================================================
             PDF EDITOR
          ======================================================== */
          ) : isEditor ? (
            <div className="apple-glass-elevated overflow-hidden rounded-[28px]">

              <div className="flex flex-col items-center px-5 py-10 sm:px-8">

                <input
                  ref={inputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onClick={(e) => {
                    (e.target as HTMLInputElement).value = "";
                  }}
                  onChange={async (event) => {
                    const file =
                      event.target.files?.[0];

                    if (!file) {
                      return;
                    }

                    await storePdfForEditor(file);

                    navigate({
                      to: "/pdf-editor",
                    });
                  }}
                />

                <button
                  type="button"
                  onClick={() =>
                    inputRef.current?.click()
                  }
                  className="apple-btn-primary inline-flex min-w-[280px] items-center justify-center gap-3.5 rounded-2xl px-7 py-3.5 text-lg font-semibold"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'color-mix(in srgb, var(--primary-foreground) 18%, transparent)' }}>
                    <Upload className="h-5 w-5" />
                  </span>

                  <span>
                    Upload PDF file
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const blankPdf =
                      await createBlankPdfFile();

                    storePdfForEditor(
                      blankPdf,
                    );

                    navigate({
                      to: "/pdf-editor",
                    });
                  }}
                  className="apple-press mt-5 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-white/[0.06]"
                  style={{ color: 'var(--text-2)' }}
                >
                  <FilePlus2 className="h-4 w-4" />

                  or start with a blank document
                </button>

                <p className="mt-4 text-sm" style={{ color: 'var(--text-3)' }}>
                  Files stay in your browser — nothing is uploaded to a server.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 border-t px-5 py-4 text-xs font-medium sm:text-sm" style={{ borderColor: 'var(--glass-border)', background: 'color-mix(in srgb, var(--surface) 25%, transparent)', color: 'var(--text-2)' }}>
                <span>
                  ✓ Edit existing text
                </span>

                <span>
                  ✓ Organize pages
                </span>

                <span>
                  ✓ Sign &amp; annotate
                </span>

                <span>
                  ✓ Download edited PDF
                </span>
              </div>
            </div>

          /* =======================================================
             ALL OTHER PDF TOOLS
          ======================================================== */
          ) : (
            <ToolRunner
              slug={slug}
              title={title}
              description={description}
            />
          )}
        </div>

        {/* =========================================================
            HOW TO USE
        ========================================================== */}
        <HowToUse
          title={`How to use ${title}`}
          subtitle=""
          className="mt-15 !px-0"
          
          steps={
            isCompare
              ? [
                  {
                    title: "Upload Version 1",
                    description:
                      "Choose the first PDF you want to use as the original version.",
                    icon: (
                      <Upload className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Upload Version 2",
                    description:
                      "Choose the second PDF you want to compare against Version 1.",
                    icon: (
                      <Upload className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Compare PDFs",
                    description:
                      "PDFVerse compares the documents page by page and detects text and visual differences.",
                    icon: (
                      <FileText className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Inspect differences",
                    description:
                      "Review changed pages, added text, removed text, and visual differences.",
                    icon: (
                      <Crop className="h-5 w-5" />
                    ),
                  },
                ]

              : isChatWithPdf
                ? [
                    {
                      title: "Upload your PDF",
                      description:
                        "Choose the PDF you want to ask questions about.",
                      icon: (
                        <Upload className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Ask a question",
                      description:
                        "Ask about the document's contents, dates, amounts, findings, or conclusions.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Get an answer",
                      description:
                        "PDFVerse analyzes the uploaded document and returns an answer based on its contents.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Continue chatting",
                      description:
                        "Ask follow-up questions without uploading the same document again.",
                      icon: (
                        <Download className="h-5 w-5" />
                      ),
                    },
                  ]

                : slug === "ocr"
                  ? [
                      {
                        title: "Upload scanned PDF",
                        description:
                          "Choose a scanned or image-only PDF to begin OCR processing.",
                        icon: (
                          <Upload className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Choose language",
                        description:
                          "Select the main language used in your document and choose the recognition quality.",
                        icon: (
                          <Crop className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Run OCR",
                        description:
                          "PDFVerse renders each page and recognizes the text directly in your browser.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Download results",
                        description:
                          "Get a searchable PDF plus TXT and DOCX versions of the extracted text.",
                        icon: (
                          <Download className="h-5 w-5" />
                        ),
                      },
                    ]

                  : [
                      {
                        title: "Upload file",
                        description:
                          `Select or drop your file into the ${title} panel.`,
                        icon: (
                          <Upload className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Choose settings",
                        description:
                          "Adjust the available options such as page ranges, text, quality, or passwords.",
                        icon: (
                          <Crop className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Process",
                        description:
                          "Run the tool and wait a moment while everything is processed in your browser.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Download",
                        description:
                          "Rename the output if you like, then download your finished file.",
                        icon: (
                          <Download className="h-5 w-5" />
                        ),
                      },
                    ]
          }

          desktopSteps={
            isCompare
              ? [
                  {
                    title: "Choose Version 1",
                    description:
                      "Select the original PDF that you want to compare.",
                    icon: (
                      <Upload className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Choose Version 2",
                    description:
                      "Select the updated PDF you want to compare with the original.",
                    icon: (
                      <Upload className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Run comparison",
                    description:
                      "PDFVerse compares matching pages and identifies differences in text and layout.",
                    icon: (
                      <FileText className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Review changes",
                    description:
                      "Inspect changed pages, similarity, added text, removed text, and visual differences.",
                    icon: (
                      <Crop className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Use the page comparison",
                    description:
                      "Select individual pages to inspect the differences between the two document versions.",
                    icon: (
                      <FileText className="h-5 w-5" />
                    ),
                  },
                  {
                    title: "Download report",
                    description:
                      "Download the generated PDF comparison report when you need a shareable record of the changes.",
                    icon: (
                      <Download className="h-5 w-5" />
                    ),
                  },
                ]

              : isChatWithPdf
                ? [
                    {
                      title: "Upload your PDF",
                      description:
                        "Select the document you want PDFVerse to understand and chat about.",
                      icon: (
                        <Upload className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Start the document chat",
                      description:
                        "After the PDF is uploaded, PDFVerse prepares it for document-based questions.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Ask anything about it",
                      description:
                        "Ask for summaries, key findings, dates, names, amounts, conclusions, or specific details.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Ask follow-up questions",
                      description:
                        "Continue the conversation to explore the same document without re-uploading it.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Verify important information",
                      description:
                        "For contracts, invoices, legal documents, or other important material, verify answers against the original PDF.",
                      icon: (
                        <FileText className="h-5 w-5" />
                      ),
                    },
                    {
                      title: "Start another document",
                      description:
                        "Upload a different PDF when you want to begin a new document conversation.",
                      icon: (
                        <Download className="h-5 w-5" />
                      ),
                    },
                  ]

                : slug === "ocr"
                  ? [
                      {
                        title: "Upload scanned PDF",
                        description:
                          "Select the scanned PDF you want to make searchable. Your document is processed in the browser.",
                        icon: (
                          <Upload className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Select OCR language",
                        description:
                          "Choose the language used in your scanned document and the recognition quality.",
                        icon: (
                          <Crop className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Recognize pages",
                        description:
                          "PDFVerse renders each page and extracts text with OCR while reporting progress.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Create searchable PDF",
                        description:
                          "OCR text is placed invisibly over the original scanned pages so the document can be searched and copied.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Export extracted text",
                        description:
                          "TXT and DOCX files are generated alongside the searchable PDF for easier reuse.",
                        icon: (
                          <Download className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Download",
                        description:
                          "Download the searchable PDF, OCR TXT, or OCR DOCX output from the result panel.",
                        icon: (
                          <Download className="h-5 w-5" />
                        ),
                      },
                    ]

                  : [
                      {
                        title: "Browse tools",
                        description:
                          "All PDF tools stay visible under the ALL view by default.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Choose a tool",
                        description:
                          "Select the PDF operation you want to perform.",
                        icon: (
                          <Crop className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Upload file",
                        description:
                          "Upload a PDF, image set, Office file, or use the input supported by the selected tool.",
                        icon: (
                          <Upload className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Set options",
                        description:
                          "Adjust page ranges, crop margins, passwords, form values, watermark settings, or conversion options.",
                        icon: (
                          <Crop className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Process",
                        description:
                          "Run the selected PDF operation.",
                        icon: (
                          <FileText className="h-5 w-5" />
                        ),
                      },
                      {
                        title: "Download",
                        description:
                          "Download the finished file from the result panel.",
                        icon: (
                          <Download className="h-5 w-5" />
                        ),
                      },
                    ]
          }
        />

        {/* =========================================================
            FAQ
        ========================================================== */}
        <ToolFAQ
          items={faqs}
          title={`Frequently asked questions `}
          subtitle={``}
        />

        <RelatedTools currentSlug={slug} />
      </Container>
    </section>
  );
}