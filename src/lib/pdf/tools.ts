import fontkit from "@pdf-lib/fontkit";
import { assetUrl, isNative } from "../native";
import { canUsePdfWorker, runPdfWorkerTask } from "./workerClient";

import {
  baseName,
  bytesOf,
  canvasToJpeg,
  decodeImageUpright,
  degrees,
  extractText,
  getPdfJsDoc,
  hexToRgb,
  jpegOrientation,
  loadPdf,
  parseRanges,
  PDFDocument,
  rasterizePdf,
  renderPageToCanvas,
  rotateImageTurns,
  rgb,
  savePdf,
  sniffImageKind,
  StandardFonts,
  textToPdf,
  winAnsiSafe,
  zipFiles,
  type ToolFile,
} from "./toolkit";

export type Field = {
  name: string;
  label: string;
  type: "text" | "textarea" | "number" | "select" | "checkbox" | "password" | "color" | "file" | "rotate";
  default?: string | number | boolean;
  placeholder?: string;
  help?: string;
  accept?: string;
  options?: Array<{ value: string; label: string }>;
};

export type ToolValues = Record<string, string | number | boolean>;

export type ToolContext = {
  files: File[];
  values: ToolValues;
  extraFiles: Record<string, File | null>;
  progress: (message: string) => void;
  progressPercent?: (percent: number) => void;
  signal?: AbortSignal;
};

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("Processing cancelled.", "AbortError");
  }
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export type ToolImpl = {
  accept: string;
  processing?: "browser" | "server";
  multiple?: boolean;
  uploadLabel?: string;
  actionLabel?: string;
  fields?: Field[];
  run: (ctx: ToolContext) => Promise<ToolFile[]>;
};

const str = (ctx: ToolContext, name: string, fallback = "") => {
  const v = ctx.values[name];
  return v === undefined || v === null ? fallback : String(v);
};
const num = (ctx: ToolContext, name: string, fallback = 0) => {
  const v = Number(ctx.values[name]);
  return Number.isFinite(v) ? v : fallback;
};
const bool = (ctx: ToolContext, name: string) => Boolean(ctx.values[name]);

const first = (ctx: ToolContext) => {
  const file = ctx.files[0];
  if (!file) throw new Error("Please choose a file first.");
  return file;
};

const PDF = "application/pdf";
const IMAGES = "image/png,image/jpeg,image/webp";

const ENV_PDF_API_BASE = import.meta.env.VITE_PDF_API_BASE_URL?.trim();
const PDF_API_BASE_URL =
  isNative() && (!ENV_PDF_API_BASE || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(ENV_PDF_API_BASE))
    ? "https://api.pdfverse.site"
    : ENV_PDF_API_BASE || "https://api.pdfverse.site";

async function runBackendConversion(
  endpoint: string,
  file: File,
  progress: (message: string) => void,
  fieldValues?: Record<string, string>,
): Promise<ToolFile> {
  progress("Uploading file securely…");

  const form = new FormData();
  form.append("file", file, file.name);

  for (const [key, value] of Object.entries(fieldValues ?? {})) {
    form.append(key, value);
  }

  const response = await fetch(`${PDF_API_BASE_URL}${endpoint}`, {
    method: "POST",
    body: form,
  }).catch((err: unknown) => {
    if (isNative()) {
      throw new Error(
        "No connection to the conversion server. Check your internet and try again — browser-only tools still work offline.",
      );
    }
    throw err;
  });

  if (!response.ok) {
    let message = `Conversion failed (HTTP ${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      // Keep the generic HTTP error when the server did not return JSON.
    }
    throw new Error(message);
  }

  progress("Preparing your converted file…");

  const blob = await response.blob();
  if (!blob.size) {
    throw new Error("The converter returned an empty file.");
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disposition.match(/filename="?([^";]+)"?/i);
  const serverName = utf8Match?.[1]
    ? decodeURIComponent(utf8Match[1])
    : asciiMatch?.[1];

  const fallback = file.name.replace(/\.[^.]+$/u, "");

  let extension = "";
  const contentType = blob.type.toLowerCase();
  if (contentType.includes("pdf")) extension = ".pdf";
  else if (contentType.includes("word") || contentType.includes("document")) extension = ".docx";
  else if (contentType.includes("spreadsheet") || contentType.includes("excel")) extension = ".xlsx";
  else if (contentType.includes("presentation") || contentType.includes("powerpoint")) extension = ".pptx";
  else if (contentType.includes("zip")) extension = ".zip";
  else if (contentType.includes("jpeg")) extension = ".jpg";

  const name = serverName?.trim() || `${fallback}${extension}`;

  return {
    name,
    blob,
  };
}

const OCR_LANGUAGES: Array<{ value: string; label: string; font: string }> = [
  { value: "eng", label: "English", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "hin", label: "Hindi", font: assetUrl("/NotoSansDevanagari-Regular.ttf") },
  { value: "spa", label: "Spanish", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "fra", label: "French", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "deu", label: "German", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "ita", label: "Italian", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "por", label: "Portuguese", font: assetUrl("/NotoSans-Regular.ttf") },
  { value: "rus", label: "Russian", font: assetUrl("/NotoSans-Regular.ttf") },
];

const OCR_FIELDS: Field[] = [
  {
    name: "language",
    label: "OCR language",
    type: "select",
    default: "eng",
    options: OCR_LANGUAGES.map(({ value, label }) => ({ value, label })),
  },
  {
    name: "quality",
    label: "Recognition quality",
    type: "select",
    default: "2",
    options: [
      { value: "1.5", label: "Fast" },
      { value: "2", label: "Balanced" },
      { value: "2.5", label: "High accuracy" },
    ],
  },
];

async function runOcr(ctx: ToolContext): Promise<ToolFile[]> {
  const file = first(ctx);
  const language = str(ctx, "language", "eng");
  const renderScale = Math.max(1, num(ctx, "quality", 2));
  const languageInfo = OCR_LANGUAGES.find((item) => item.value === language) ?? OCR_LANGUAGES[0]!;

  ctx.progress("Loading OCR engine…");
  ctx.progressPercent?.(5);
  throwIfAborted(ctx.signal);

  // Tesseract WASM core + language packs load from CDN over HTTPS — works in
  // the APK whenever there is a connection. First run downloads language
  // data, so we surface a clear offline error for it below.
  const { createWorker } = await import("tesseract.js");
  let currentPageIndex = 0;
  let totalPagesForProgress = 1;
  const worker = await createWorker(language, 1, {
    logger: (message: { status?: string; progress?: number }) => {
      if (message.status === "recognizing text" && typeof message.progress === "number") {
        const sub = Math.round(message.progress * 100);
        const overall = Math.round(
          ((currentPageIndex + message.progress) / Math.max(1, totalPagesForProgress)) * 90 + 8,
        );
        ctx.progress(`Recognizing page ${currentPageIndex + 1} of ${totalPagesForProgress}… ${sub}%`);
        ctx.progressPercent?.(Math.min(98, overall));
      }
    },
  }).catch((err: unknown) => {
    if (isNative()) {
      throw new Error(
        "Could not load the OCR engine. Connect to the internet and try again (first run downloads language data).",
      );
    }
    throw err;
  });

  const onAbort = () => {
    void worker.terminate().catch(() => {});
  };
  ctx.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    throwIfAborted(ctx.signal);
    const source = await getPdfJsDoc(file);
    totalPagesForProgress = source.numPages;
    const output = await loadPdf(file);
    const pages = output.getPages();
    const pageTexts: string[] = [];

    ctx.progress(`Preparing ${source.numPages} page${source.numPages === 1 ? "" : "s"}…`);

    // Custom TTF fonts require fontkit before PDFDocument.embedFont().
    // This is required for both Latin and Devanagari OCR output.
    output.registerFontkit(fontkit);

    const fontBytes = new Uint8Array(
      await (await fetch(languageInfo.font)).arrayBuffer(),
    );
    const font = await output.embedFont(fontBytes, { subset: false });

    for (let index = 0; index < source.numPages; index += 1) {
      throwIfAborted(ctx.signal);
      currentPageIndex = index;
      const pageNumber = index + 1;
      ctx.progress(`OCR page ${pageNumber} of ${source.numPages}…`);
      ctx.progressPercent?.(Math.round((index / Math.max(1, source.numPages)) * 90 + 8));

      const sourcePage = await source.getPage(pageNumber);
      const canvas = await renderPageToCanvas(sourcePage, renderScale);
      throwIfAborted(ctx.signal);
      const result = await worker.recognize(
        canvas,
        {},
        { blocks: true },
      );
      await yieldToMain();
      const data = result.data as {
        text?: string;
        blocks?: Array<{
          paragraphs?: Array<{
            lines?: Array<{
              words?: Array<{
                text?: string;
                confidence?: number;
                bbox?: { x0: number; y0: number; x1: number; y1: number };
              }>;
            }>;
          }>;
        }>;
      };

      const text = (data.text ?? "").trim();
      pageTexts.push(text);

      const pdfPage = pages[index];
      if (!pdfPage) continue;

      const { width, height } = pdfPage.getSize();
      const scaleX = width / canvas.width;
      const scaleY = height / canvas.height;
      const words = (data.blocks ?? [])
        .flatMap((block) => block.paragraphs ?? [])
        .flatMap((paragraph) => paragraph.lines ?? [])
        .flatMap((line) => line.words ?? []);

      for (const word of words) {
        const value = (word.text ?? "").trim();
        const bbox = word.bbox;
        const confidence = Number(word.confidence ?? 0);

        if (!value || !bbox || confidence < 20) continue;

        const x = Math.max(0, bbox.x0 * scaleX);
        const wordHeight = Math.max(4, (bbox.y1 - bbox.y0) * scaleY);
        const size = Math.max(4, Math.min(72, wordHeight * 0.95));
        const y = Math.max(
          0,
          height - bbox.y1 * scaleY + size * 0.12,
        );

        try {
          pdfPage.drawText(value, {
            x,
            y,
            size,
            font,
            color: rgb(0, 0, 0),
            opacity: 0.001,
            maxWidth: Math.max(4, width - x),
          });
        } catch {
          // A single unsupported glyph should not abort the whole OCR job.
        }
      }
    }

    const text = pageTexts
      .map((value, index) => `--- Page ${index + 1} ---\n${value}`)
      .join("\n\n");

    const { Document, Packer, Paragraph, TextRun } = await import("docx");
    const children = pageTexts.flatMap((value, index) => {
      const lines = value.split(/\r?\n/u);
      return [
        new Paragraph({
          children: [
            new TextRun({
              text: `Page ${index + 1}`,
              bold: true,
              size: 26,
            }),
          ],
        }),
        ...lines.map(
          (line) =>
            new Paragraph({
              children: [new TextRun({ text: line })],
            }),
        ),
      ];
    });

    const docx = new Document({
      sections: [{ children }],
    });
    const docxBlob = await Packer.toBlob(docx);

    const searchablePdf = await savePdf(
      output,
      `${baseName(file.name)}-searchable.pdf`,
    );

    return [
      searchablePdf,
      {
        name: `${baseName(file.name)}-ocr.txt`,
        blob: new Blob([text], {
          type: "text/plain;charset=utf-8",
        }),
      },
      {
        name: `${baseName(file.name)}-ocr.docx`,
        blob: docxBlob,
      },
    ];
  } finally {
    ctx.signal?.removeEventListener("abort", onAbort);
    await worker.terminate().catch(() => {});
  }
}

const POSITIONS: Array<{ value: string; label: string }> = [
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-center", label: "Top center" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
];

function placeXY(
  position: string,
  pageW: number,
  pageH: number,
  textW: number,
  size: number,
  margin = 36,
) {
  const [vertical, horizontal] = position.split("-");
  const y = vertical === "top" ? pageH - margin - size : margin;
  const x =
    horizontal === "left"
      ? margin
      : horizontal === "right"
        ? pageW - margin - textW
        : (pageW - textW) / 2;
  return { x, y };
}

async function embedImage(doc: PDFDocument, file: File | Blob) {
  const bytes = await bytesOf(file);
  const kind = sniffImageKind(bytes);
  // pdf-lib embeds raw bytes and ignores EXIF, so a rotated phone photo
  // would come out sideways. Rotated JPEGs must be decoded and re-encoded.
  const needsRotation = kind === "jpeg" && jpegOrientation(bytes) !== 1;
  if (!needsRotation) {
    try {
      if (kind === "png") return await doc.embedPng(bytes);
      if (kind === "jpeg") return await doc.embedJpg(bytes);
    } catch {
      // Mislabelled or unsupported file — fall through to the canvas decode.
    }
  }
  // Decode upright (honours EXIF) and convert anything else (webp, gif,
  // mislabelled files) into a safe format at the same time.
  const decoded = await decodeImageUpright(file as Blob, kind);
  return kind === "png"
    ? doc.embedPng(await bytesOf(decoded))
    : doc.embedJpg(await bytesOf(decoded));
}

async function imagesToPdf(
  files: File[],
  opts: {
    pageSize: string;
    margin: number;
    orientation?: string;
    matchFirst?: boolean;
    rotateAll?: number;
    progress: (m: string) => void;
  },
): Promise<PDFDocument> {
  const turns = ((opts.rotateAll ?? 0) % 4 + 4) % 4;
  const doc = await PDFDocument.create();
  let firstDims: { width: number; height: number; isLandscape: boolean } | null = null;

  for (const [index, file] of files.entries()) {
    opts.progress(`Adding image ${index + 1} of ${files.length}…`);
    const kind = sniffImageKind(await bytesOf(file));
    let sourceBlob: Blob = await decodeImageUpright(file, kind);

    // Measure decoded dimensions
    const bitmap = await createImageBitmap(sourceBlob);
    let imgW = bitmap.width;
    let imgH = bitmap.height;
    bitmap.close?.();

    if (index === 0) {
      firstDims = {
        width: imgW,
        height: imgH,
        isLandscape: imgW > imgH,
      };
    }

    const shouldMatchFirst = Boolean(opts.matchFirst || opts.orientation === "match-first");

    // Check if the image is already portrait or landscape
    const isAlreadyPortrait = imgH >= imgW;
    const isAlreadyLandscape = imgW >= imgH;

    let needsRotation = false;

    if (shouldMatchFirst && firstDims) {
      // Match first photo: if photo 1 is portrait, only rotate if not already portrait;
      // if photo 1 is landscape, only rotate if not already landscape.
      if (firstDims.isLandscape) {
        needsRotation = !isAlreadyLandscape;
      } else {
        needsRotation = !isAlreadyPortrait;
      }
    } else if (opts.orientation === "portrait") {
      // If already portrait, do NOT change orientation! Only rotate if landscape.
      needsRotation = !isAlreadyPortrait;
    } else if (opts.orientation === "landscape") {
      // If already landscape, do NOT change orientation! Only rotate if portrait.
      needsRotation = !isAlreadyLandscape;
    }

    if (needsRotation) {
      sourceBlob = await rotateImageTurns(sourceBlob, kind, 1);
      const temp = imgW;
      imgW = imgH;
      imgH = temp;
    }

    if (turns) {
      sourceBlob = await rotateImageTurns(sourceBlob, kind, turns);
      if (turns % 2 === 1) {
        const temp = imgW;
        imgW = imgH;
        imgH = temp;
      }
    }

    const image = kind === "png"
      ? await doc.embedPng(await bytesOf(sourceBlob))
      : await doc.embedJpg(await bytesOf(sourceBlob));

    const a4 = { w: 595.28, h: 841.89 };
    let size: { w: number; h: number };

    if (shouldMatchFirst && firstDims) {
      if (opts.pageSize === "fit") {
        size = { w: image.width, h: image.height };
      } else {
        size = firstDims.isLandscape ? { w: a4.h, h: a4.w } : a4;
      }
    } else if (opts.orientation === "landscape") {
      // Landscape pages (842 x 595 pt)
      size = opts.pageSize === "fit" ? { w: image.width, h: image.height } : { w: a4.h, h: a4.w };
    } else if (opts.orientation === "portrait") {
      // Portrait pages (595 x 842 pt)
      size = opts.pageSize === "fit" ? { w: image.width, h: image.height } : a4;
    } else {
      // Auto
      size =
        opts.pageSize === "fit"
          ? { w: image.width, h: image.height }
          : image.width > image.height
            ? { w: a4.h, h: a4.w }
            : a4;
    }

    const page = doc.addPage([size.w, size.h]);
    const maxW = size.w - opts.margin * 2;
    const maxH = size.h - opts.margin * 2;
    const scale = Math.min(maxW / image.width, maxH / image.height, 1);
    const w = image.width * scale;
    const h = image.height * scale;
    page.drawImage(image, { x: (size.w - w) / 2, y: (size.h - h) / 2, width: w, height: h });
  }
  return doc;
}

async function stampText(
  ctx: ToolContext,
  opts: {
    text: (page: number, total: number, name: string) => string;
    size: number;
    color: string;
    opacity: number;
    position: string;
    rotate?: number;
    pagesInput?: string;
    file?: File;
  },
) {
  const file = opts.file ?? first(ctx);
  const doc = await loadPdf(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const targets = new Set(parseRanges(opts.pagesInput ?? "", pages.length));
  pages.forEach((page, index) => {
    if (!targets.has(index)) return;
    const text = winAnsiSafe(opts.text(index + 1, pages.length, baseName(file.name)));
    if (!text) return;
    const { width, height } = page.getSize();
    const textW = font.widthOfTextAtSize(text, opts.size);
    const { x, y } = placeXY(opts.position, width, height, textW, opts.size);
    page.drawText(text, {
      x: opts.rotate ? width / 2 - textW / 2 : x,
      y: opts.rotate ? height / 2 : y,
      size: opts.size,
      font,
      color: hexToRgb(opts.color),
      opacity: opts.opacity,
      ...(opts.rotate ? { rotate: degrees(opts.rotate) } : {}),
    });
  });
  return { doc, file };
}

const watermarkFields: Field[] = [
  { name: "text", label: "Watermark text", type: "text", default: "CONFIDENTIAL" },
  { name: "size", label: "Font size", type: "number", default: 60 },
  { name: "color", label: "Colour", type: "color", default: "#7c3aed" },
  { name: "opacity", label: "Opacity (0-1)", type: "number", default: 0.18 },
  { name: "angle", label: "Rotation (degrees)", type: "number", default: 45 },
  { name: "pages", label: "Pages", type: "text", placeholder: "all, or 1-3,7", default: "" },
];

const headerFooterFields: Field[] = [
  { name: "header", label: "Header text", type: "text", default: "" },
  { name: "footer", label: "Footer text", type: "text", default: "" },
  { name: "size", label: "Font size", type: "number", default: 10 },
  { name: "color", label: "Colour", type: "color", default: "#475569" },
  { name: "numbers", label: "Append page numbers to footer", type: "checkbox", default: true },
  { name: "date", label: "Append today's date to header", type: "checkbox", default: false },
  { name: "filename", label: "Append file name to header", type: "checkbox", default: false },
];

async function applyHeaderFooter(ctx: ToolContext, file: File): Promise<ToolFile> {
  const doc = await loadPdf(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = num(ctx, "size", 10);
  const color = hexToRgb(str(ctx, "color", "#475569"));
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    const { width, height } = page.getSize();
    const headerParts = [str(ctx, "header")];
    if (bool(ctx, "date")) headerParts.push(new Date().toLocaleDateString());
    if (bool(ctx, "filename")) headerParts.push(baseName(file.name));
    const header = winAnsiSafe(headerParts.filter(Boolean).join("  •  "));
    const footerParts = [str(ctx, "footer")];
    if (bool(ctx, "numbers")) footerParts.push(`Page ${index + 1} of ${pages.length}`);
    const footer = winAnsiSafe(footerParts.filter(Boolean).join("  •  "));
    if (header) {
      const w = font.widthOfTextAtSize(header, size);
      page.drawText(header, { x: (width - w) / 2, y: height - 28, size, font, color });
    }
    if (footer) {
      const w = font.widthOfTextAtSize(footer, size);
      page.drawText(footer, { x: (width - w) / 2, y: 20, size, font, color });
    }
  });
  return savePdf(doc, `${baseName(file.name)}-header-footer.pdf`);
}

async function compressOne(ctx: ToolContext, file: File): Promise<ToolFile> {
  const level = str(ctx, "level", "medium");
  const presets: Record<string, { scale: number; quality: number }> = {
    low: { scale: 1.6, quality: 0.86 },
    medium: { scale: 1.2, quality: 0.7 },
    high: { scale: 0.9, quality: 0.5 },
  };
  const preset = presets[level] ?? presets["medium"]!;
  const grayscale = bool(ctx, "grayscale");
  const doc = await rasterizePdf(file, { ...preset, grayscale });
  const out = await savePdf(doc, `${baseName(file.name)}-compressed.pdf`);
  if (out.blob.size >= file.size && !grayscale) {
    // Rasterising made it bigger: fall back to a clean structural re-save.
    const clean = await loadPdf(file);
    return savePdf(clean, `${baseName(file.name)}-compressed.pdf`);
  }
  return out;
}

async function repairOne(file: File): Promise<ToolFile> {
  try {
    const doc = await loadPdf(file);
    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, doc.getPageIndices());
    copied.forEach((page) => out.addPage(page));
    if (out.getPageCount() > 0) return savePdf(out, `${baseName(file.name)}-repaired.pdf`);
  } catch {
    /* fall through to rasterised rebuild */
  }
  const doc = await rasterizePdf(file, { scale: 1.5, quality: 0.85 });
  return savePdf(doc, `${baseName(file.name)}-repaired.pdf`);
}

async function protectOne(file: File, userPassword: string, ownerPassword: string) {
  const doc = await loadPdf(file);
  doc.encrypt({ userPassword, ownerPassword: ownerPassword || userPassword });
  return savePdf(doc, `${baseName(file.name)}-protected.pdf`);
}

async function unlockOne(file: File, password: string) {
  const doc = await loadPdf(file, password);
  const out = await PDFDocument.create();
  const copied = await out.copyPages(doc, doc.getPageIndices());
  copied.forEach((page) => out.addPage(page));
  return savePdf(out, `${baseName(file.name)}-unlocked.pdf`);
}

async function batch(
  ctx: ToolContext,
  worker: (file: File) => Promise<ToolFile>,
  zipName: string,
): Promise<ToolFile[]> {
  if (ctx.files.length === 0) throw new Error("Please choose at least one file.");
  const out: ToolFile[] = [];
  for (const [index, file] of ctx.files.entries()) {
      ctx.progress(`Processing ${index + 1} of ${ctx.files.length}: ${file.name}`);
      ctx.progressPercent?.(Math.round((index / Math.max(1, ctx.files.length)) * 95));
      throwIfAborted(ctx.signal);
      await yieldToMain();
    out.push(await worker(file));
  }
  if (out.length === 1) return out;
  return [await zipFiles(out, zipName)];
}

export const toolImpls: Record<string, ToolImpl> = {
  "ocr": {
    accept: PDF,
    uploadLabel: "Select scanned PDF",
    actionLabel: "Start OCR",
    fields: OCR_FIELDS,
    run: runOcr,
  },
  /* ------------------------------------------------------------------ organize */
  merge: {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select two or more PDFs",
    fields: [
      {
        name: "fit",
        label: "Page sizing",
        type: "select",
        default: "preserve",
        options: [
          { value: "preserve", label: "Preserve original page sizes" },
          { value: "fit", label: "Fit each page to its content (rasterize)" },
        ],
      },
    ],
    run: async (ctx) => {
      if (ctx.files.length < 2) throw new Error("Choose at least two PDFs to merge.");
      const fitMode = str(ctx, "fit", "preserve");
      const out = await PDFDocument.create();

      if (fitMode === "fit") {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = assetUrl("/pdf.worker.min.mjs");

        for (const [fileIndex, file] of ctx.files.entries()) {
          ctx.progress(`Processing ${file.name} (${fileIndex + 1} of ${ctx.files.length})…`);
          throwIfAborted(ctx.signal);
          const src = await getPdfJsDoc(file);
          for (let i = 1; i <= src.numPages; i += 1) {
            throwIfAborted(ctx.signal);
            ctx.progress(`  Rasterizing page ${i} of ${src.numPages}…`);
            ctx.progressPercent?.(Math.round(((i - 1) / Math.max(1, src.numPages)) * 90));
            await yieldToMain();
            const page = await src.getPage(i);
            const canvas = await renderPageToCanvas(page, 2);
            const jpeg = await canvasToJpeg(canvas, 0.92);
            const image = await out.embedJpg(await bytesOf(jpeg));
            // Page size is in points (the scale-1 viewport), NOT canvas
            // pixels — using canvas.width here made every page 2x too big.
            const base = page.getViewport({ scale: 1 });
            const newPage = out.addPage([base.width, base.height]);
            newPage.drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });
          }
        }
      } else {
        if (canUsePdfWorker()) {
          ctx.progress("Preparing PDFs for background merge…");
          const buffers: ArrayBuffer[] = [];
          for (const [index, file] of ctx.files.entries()) {
            throwIfAborted(ctx.signal);
            ctx.progress(`Reading file ${index + 1} of ${ctx.files.length}…`);
            buffers.push(await file.arrayBuffer());
          }
          const mergedBuffer = await runPdfWorkerTask(
            { type: "merge", buffers },
            {
              signal: ctx.signal,
              onProgress: (message, percent) => {
                ctx.progress(message);
                ctx.progressPercent?.(percent);
              },
            },
          );
          return [
            {
              name: "merged.pdf",
              blob: new Blob([mergedBuffer], { type: "application/pdf" }),
            },
          ];
        }

        for (const [index, file] of ctx.files.entries()) {
          ctx.progress(`Merging ${index + 1} of ${ctx.files.length}…`);
          throwIfAborted(ctx.signal);
          await yieldToMain();
          const doc = await loadPdf(file);
          const pages = await out.copyPages(doc, doc.getPageIndices());
          pages.forEach((page) => out.addPage(page));
        }
      }
      return [await savePdf(out, "merged.pdf")];
    },
  },

  split: {
    accept: PDF,
    fields: [
      {
        name: "mode",
        label: "Split mode",
        type: "select",
        default: "each",
        options: [
          { value: "each", label: "One file per page" },
          { value: "ranges", label: "Custom ranges" },
          { value: "every", label: "Every N pages" },
        ],
      },
      {
        name: "ranges",
        label: "Ranges (for custom mode)",
        type: "text",
        placeholder: "1-3, 4-6, 7-",
        default: "",
      },
      { name: "every", label: "Pages per file (for every-N)", type: "number", default: 2 },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const src = await loadPdf(file);
      const total = src.getPageCount();
      const mode = str(ctx, "mode", "each");
      const groups: number[][] = [];
      if (mode === "each") {
        for (let i = 0; i < total; i += 1) groups.push([i]);
      } else if (mode === "every") {
        const n = Math.max(1, num(ctx, "every", 2));
        for (let i = 0; i < total; i += n) {
          groups.push(Array.from({ length: Math.min(n, total - i) }, (_, k) => i + k));
        }
      } else {
        const chunks = str(ctx, "ranges").split(",").map((c) => c.trim()).filter(Boolean);
        if (chunks.length === 0) throw new Error("Enter at least one range, e.g. 1-3, 4-6.");
        for (const chunk of chunks) groups.push(parseRanges(chunk, total));
      }
      const parts: ToolFile[] = [];
      for (const [index, group] of groups.entries()) {
        if (group.length === 0) continue;
        ctx.progress(`Writing part ${index + 1} of ${groups.length}…`);
        const out = await PDFDocument.create();
        const pages = await out.copyPages(src, group);
        pages.forEach((page) => out.addPage(page));
        parts.push(await savePdf(out, `${baseName(file.name)}-part-${index + 1}.pdf`));
      }
      if (parts.length === 0) {
        throw new Error(
          `None of those ranges matched this PDF's ${total} page${total === 1 ? "" : "s"}. Check the ranges and try again.`,
        );
      }
      if (parts.length === 1) return parts;
      return [await zipFiles(parts, `${baseName(file.name)}-split.zip`)];
    },
  },

  "remove-pages": {
    accept: PDF,
    fields: [
      { name: "pages", label: "Pages to remove", type: "text", placeholder: "2,5-7", default: "" },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const src = await loadPdf(file);
      const total = src.getPageCount();
      const remove = new Set(parseRanges(str(ctx, "pages"), total));
      if (remove.size === 0) throw new Error("Enter which pages to remove, e.g. 2,5-7.");
      const keep = Array.from({ length: total }, (_, i) => i).filter((i) => !remove.has(i));
      if (keep.length === 0) throw new Error("You cannot remove every page.");
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, keep);
      pages.forEach((page) => out.addPage(page));
      return [await savePdf(out, `${baseName(file.name)}-pages-removed.pdf`)];
    },
  },

  "extract-pages": {
    accept: PDF,
    fields: [
      { name: "pages", label: "Pages to extract", type: "text", placeholder: "1-3,8", default: "" },
      { name: "separate", label: "Save each page as its own PDF", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const src = await loadPdf(file);
      const indexes = parseRanges(str(ctx, "pages"), src.getPageCount());
      if (indexes.length === 0) throw new Error("Enter which pages to extract, e.g. 1-3,8.");
      if (bool(ctx, "separate")) {
        const parts: ToolFile[] = [];
        for (const index of indexes) {
          const out = await PDFDocument.create();
          const [page] = await out.copyPages(src, [index]);
          if (page) out.addPage(page);
          parts.push(await savePdf(out, `${baseName(file.name)}-page-${index + 1}.pdf`));
        }
        return parts.length === 1
          ? parts
          : [await zipFiles(parts, `${baseName(file.name)}-pages.zip`)];
      }
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, indexes);
      pages.forEach((page) => out.addPage(page));
      return [await savePdf(out, `${baseName(file.name)}-extracted.pdf`)];
    },
  },

  organize: {
    accept: PDF,
    fields: [
      {
        name: "order",
        label: "New page order",
        type: "text",
        placeholder: "3,1,2,4-",
        default: "",
        help: "List pages in the order you want them. Ranges are allowed.",
      },
      { name: "reverse", label: "Reverse the whole document instead", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const src = await loadPdf(file);
      const total = src.getPageCount();
      let order: number[];
      if (bool(ctx, "reverse")) {
        order = Array.from({ length: total }, (_, i) => total - 1 - i);
      } else {
        const raw = str(ctx, "order").trim();
        if (!raw) throw new Error("Enter the new page order, e.g. 3,1,2.");
        order = [];
        for (const chunk of raw.split(/[,\s]+/).filter(Boolean)) {
          for (const index of parseRanges(chunk, total)) order.push(index);
        }
      }
      if (order.length === 0) throw new Error("That order did not match any pages.");
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, order);
      pages.forEach((page) => out.addPage(page));
      return [await savePdf(out, `${baseName(file.name)}-organized.pdf`)];
    },
  },

  "add-pages": {
    accept: PDF,
    fields: [
      { name: "source", label: "PDF to insert", type: "file", accept: PDF },
      {
        name: "at",
        label: "Insert after page (0 = beginning)",
        type: "number",
        default: 0,
      },
      { name: "which", label: "Pages from that PDF", type: "text", placeholder: "all", default: "" },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const donorFile = ctx.extraFiles["source"];
      if (!donorFile) throw new Error("Choose the PDF whose pages you want to insert.");
      const base = await loadPdf(file);
      const donor = await loadPdf(donorFile);
      const indexes = parseRanges(str(ctx, "which"), donor.getPageCount());
      const at = Math.max(0, Math.min(num(ctx, "at", 0), base.getPageCount()));
      const copied = await base.copyPages(donor, indexes);
      copied.forEach((page, offset) => base.insertPage(at + offset, page));
      return [await savePdf(base, `${baseName(file.name)}-with-added-pages.pdf`)];
    },
  },

  rotate: {
    accept: PDF,
    fields: [
      {
        name: "angle",
        label: "Rotation",
        type: "select",
        default: "90",
        options: [
          { value: "90", label: "90° clockwise" },
          { value: "180", label: "180°" },
          { value: "270", label: "90° counter-clockwise" },
        ],
      },
      { name: "pages", label: "Pages", type: "text", placeholder: "all, or 1-3", default: "" },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const doc = await loadPdf(file);
      const pages = doc.getPages();
      const targets = new Set(parseRanges(str(ctx, "pages"), pages.length));
      const angle = num(ctx, "angle", 90);
      pages.forEach((page, index) => {
        if (!targets.has(index)) return;
        page.setRotation(degrees((page.getRotation().angle + angle) % 360));
      });
      return [await savePdf(doc, `${baseName(file.name)}-rotated.pdf`)];
    },
  },

  "add-page-numbers": {
    accept: PDF,
    fields: [
      {
        name: "format",
        label: "Format",
        type: "select",
        default: "n-of-total",
        options: [
          { value: "n", label: "1" },
          { value: "n-of-total", label: "1 of 10" },
          { value: "page-n", label: "Page 1" },
        ],
      },
      { name: "position", label: "Position", type: "select", default: "bottom-center", options: POSITIONS },
      { name: "size", label: "Font size", type: "number", default: 11 },
      { name: "color", label: "Colour", type: "color", default: "#334155" },
      { name: "start", label: "Start numbering at", type: "number", default: 1 },
      { name: "pages", label: "Pages", type: "text", placeholder: "all", default: "" },
    ],
    run: async (ctx) => {
      const format = str(ctx, "format", "n-of-total");
      const start = num(ctx, "start", 1);
      const { doc, file } = await stampText(ctx, {
        text: (page, total) => {
          const n = page + start - 1;
          if (format === "n") return String(n);
          if (format === "page-n") return `Page ${n}`;
          return `${n} of ${total}`;
        },
        size: num(ctx, "size", 11),
        color: str(ctx, "color", "#334155"),
        opacity: 1,
        position: str(ctx, "position", "bottom-center"),
        pagesInput: str(ctx, "pages"),
      });
      return [await savePdf(doc, `${baseName(file.name)}-numbered.pdf`)];
    },
  },

  compare: {
    accept: PDF,
    fields: [{ name: "other", label: "Second PDF", type: "file", accept: PDF }],
    run: async (ctx) => {
      const left = first(ctx);
      const right = ctx.extraFiles["other"];
      if (!right) throw new Error("Choose a second PDF to compare against.");
      ctx.progress("Reading both documents…");
      const a = await extractText(left);
      const b = await extractText(right);
      const blocks: Array<{ text: string; bold?: boolean; size?: number }> = [
        { text: `A: ${left.name} (${a.length} pages)`, size: 11 },
        { text: `B: ${right.name} (${b.length} pages)`, size: 11 },
        { text: "" },
      ];
      const pages = Math.max(a.length, b.length);
      let differences = 0;
      for (let i = 0; i < pages; i += 1) {
        const la = a[i]?.lines ?? [];
        const lb = b[i]?.lines ?? [];
        const rows = Math.max(la.length, lb.length);
        const pageDiffs: string[] = [];
        for (let r = 0; r < rows; r += 1) {
          const x = la[r] ?? "";
          const y = lb[r] ?? "";
          if (x !== y) {
            pageDiffs.push(`- A: ${x || "(missing)"}`);
            pageDiffs.push(`+ B: ${y || "(missing)"}`);
          }
        }
        differences += pageDiffs.length / 2;
        blocks.push({ text: `Page ${i + 1} — ${pageDiffs.length ? `${pageDiffs.length / 2} changed lines` : "identical"}`, bold: true, size: 13 });
        for (const line of pageDiffs.slice(0, 60)) blocks.push({ text: line, size: 10 });
        blocks.push({ text: "" });
      }
      blocks.splice(2, 0, { text: `Total changed lines: ${differences}`, bold: true });
      const doc = await textToPdf(blocks, { title: "PDF comparison report" });
      return [await savePdf(doc, "comparison-report.pdf")];
    },
  },

  /* ---------------------------------------------------------------------- edit */
  watermark: {
    accept: PDF,
    fields: watermarkFields,
    run: async (ctx) => {
      const text = str(ctx, "text", "CONFIDENTIAL");
      const { doc, file } = await stampText(ctx, {
        text: () => text,
        size: num(ctx, "size", 60),
        color: str(ctx, "color", "#7c3aed"),
        opacity: num(ctx, "opacity", 0.18),
        position: "center",
        rotate: num(ctx, "angle", 45),
        pagesInput: str(ctx, "pages"),
      });
      return [await savePdf(doc, `${baseName(file.name)}-watermarked.pdf`)];
    },
  },

  "image-watermark": {
    accept: PDF,
    fields: [
      { name: "image", label: "Watermark image", type: "file", accept: IMAGES },
      { name: "scale", label: "Width (% of page)", type: "number", default: 40 },
      { name: "opacity", label: "Opacity (0-1)", type: "number", default: 0.25 },
      { name: "position", label: "Position", type: "select", default: "center", options: [{ value: "center", label: "Center" }, ...POSITIONS] },
      { name: "pages", label: "Pages", type: "text", placeholder: "all", default: "" },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const imageFile = ctx.extraFiles["image"];
      if (!imageFile) throw new Error("Choose the image to stamp onto the PDF.");
      const doc = await loadPdf(file);
      const image = await embedImage(doc, imageFile);
      const pages = doc.getPages();
      const targets = new Set(parseRanges(str(ctx, "pages"), pages.length));
      const position = str(ctx, "position", "center");
      pages.forEach((page, index) => {
        if (!targets.has(index)) return;
        const { width, height } = page.getSize();
        const w = (width * Math.max(5, num(ctx, "scale", 40))) / 100;
        const h = (image.height / image.width) * w;
        const spot =
          position === "center"
            ? { x: (width - w) / 2, y: (height - h) / 2 }
            : placeXY(position, width, height, w, h);
        page.drawImage(image, {
          x: spot.x,
          y: spot.y,
          width: w,
          height: h,
          opacity: num(ctx, "opacity", 0.25),
        });
      });
      return [await savePdf(doc, `${baseName(file.name)}-watermarked.pdf`)];
    },
  },

  crop: {
    accept: PDF,
    fields: [
      { name: "top", label: "Top margin (%)", type: "number", default: 5 },
      { name: "bottom", label: "Bottom margin (%)", type: "number", default: 5 },
      { name: "left", label: "Left margin (%)", type: "number", default: 5 },
      { name: "right", label: "Right margin (%)", type: "number", default: 5 },
      { name: "pages", label: "Pages", type: "text", placeholder: "all", default: "" },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const doc = await loadPdf(file);
      const pages = doc.getPages();
      const targets = new Set(parseRanges(str(ctx, "pages"), pages.length));
      pages.forEach((page, index) => {
        if (!targets.has(index)) return;
        const { width, height } = page.getSize();
        const left = (width * num(ctx, "left", 0)) / 100;
        const right = (width * num(ctx, "right", 0)) / 100;
        const top = (height * num(ctx, "top", 0)) / 100;
        const bottom = (height * num(ctx, "bottom", 0)) / 100;
        const w = Math.max(20, width - left - right);
        const h = Math.max(20, height - top - bottom);
        page.setCropBox(left, bottom, w, h);
        page.setMediaBox(left, bottom, w, h);
      });
      return [await savePdf(doc, `${baseName(file.name)}-cropped.pdf`)];
    },
  },

  forms: {
    accept: PDF,
    fields: [
      {
        name: "values",
        label: "Field values",
        type: "textarea",
        placeholder: "FieldName = value\nAnotherField = value",
        default: "",
        help: "Leave empty to only inspect the form. One field per line.",
      },
      { name: "flatten", label: "Flatten the form (make values permanent)", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const doc = await loadPdf(file);
      const form = doc.getForm();
      const fields = form.getFields();
      const raw = str(ctx, "values").trim();
      if (!raw) {
        const names = fields.map((f) => `${f.getName()}  (${f.constructor.name.replace("PDF", "")})`);
        const report = await textToPdf(
          names.length
            ? names.map((n) => ({ text: n, size: 11 }))
            : [{ text: "This PDF has no interactive form fields.", size: 12 }],
          { title: `Form fields in ${file.name}` },
        );
        return [await savePdf(report, `${baseName(file.name)}-form-fields.pdf`)];
      }
      for (const line of raw.split("\n")) {
        const [name, ...rest] = line.split("=");
        if (!name || rest.length === 0) continue;
        const value = rest.join("=").trim();
        const key = name.trim();
        try {
          const field = form.getFieldMaybe(key);
          if (!field) continue;
          const kind = field.constructor.name;
          if (kind.includes("TextField")) form.getTextField(key).setText(value);
          else if (kind.includes("CheckBox")) {
            const cb = form.getCheckBox(key);
            if (/^(1|true|yes|on|x)$/i.test(value)) cb.check();
            else cb.uncheck();
          } else if (kind.includes("Dropdown")) form.getDropdown(key).select(value);
          else if (kind.includes("OptionList")) form.getOptionList(key).select(value);
          else if (kind.includes("RadioGroup")) form.getRadioGroup(key).select(value);
        } catch {
          /* skip fields that reject the value */
        }
      }
      if (bool(ctx, "flatten")) form.flatten();
      return [await savePdf(doc, `${baseName(file.name)}-filled.pdf`)];
    },
  },

  "header-footer": {
    accept: PDF,
    fields: headerFooterFields,
    run: async (ctx) => [await applyHeaderFooter(ctx, first(ctx))],
  },

  compress: {
    accept: PDF,
    fields: [
      {
        name: "level",
        label: "Compression level",
        type: "select",
        default: "medium",
        options: [
          { value: "low", label: "Light — best quality" },
          { value: "medium", label: "Recommended" },
          { value: "high", label: "Strong — smallest file" },
        ],
      },
      { name: "grayscale", label: "Convert to grayscale", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      ctx.progress("Compressing…");
      return [await compressOne(ctx, file)];
    },
  },

  sign: {
    accept: PDF,
    fields: [
      { name: "image", label: "Signature image (optional)", type: "file", accept: IMAGES },
      { name: "text", label: "Or type your signature", type: "text", default: "" },
      { name: "page", label: "Page (0 = last page)", type: "number", default: 0 },
      { name: "position", label: "Position", type: "select", default: "bottom-right", options: POSITIONS },
      { name: "size", label: "Signature size", type: "number", default: 28 },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const doc = await loadPdf(file);
      const pages = doc.getPages();
      const wanted = num(ctx, "page", 0);
      const page = pages[wanted > 0 ? Math.min(wanted, pages.length) - 1 : pages.length - 1];
      if (!page) throw new Error("This PDF has no pages.");
      const { width, height } = page.getSize();
      const size = num(ctx, "size", 28);
      const imageFile = ctx.extraFiles["image"];
      if (imageFile) {
        const image = await embedImage(doc, imageFile);
        const w = size * 6;
        const h = (image.height / image.width) * w;
        const spot = placeXY(str(ctx, "position", "bottom-right"), width, height, w, h);
        page.drawImage(image, { x: spot.x, y: spot.y, width: w, height: h });
      } else {
        const text = winAnsiSafe(str(ctx, "text").trim());
        if (!text) throw new Error("Upload a signature image or type your name.");
        const font = await doc.embedFont(StandardFonts.HelveticaOblique);
        const w = font.widthOfTextAtSize(text, size);
        const spot = placeXY(str(ctx, "position", "bottom-right"), width, height, w, size);
        page.drawText(text, { x: spot.x, y: spot.y, size, font, color: rgb(0.05, 0.05, 0.35) });
      }
      return [await savePdf(doc, `${baseName(file.name)}-signed.pdf`)];
    },
  },

  repair: {
    accept: PDF,
    run: async (ctx) => {
      ctx.progress("Rebuilding the document…");
      return [await repairOne(first(ctx))];
    },
  },

  "metadata-editor": {
    accept: PDF,
    fields: [
      { name: "title", label: "Title", type: "text", default: "" },
      { name: "author", label: "Author", type: "text", default: "" },
      { name: "subject", label: "Subject", type: "text", default: "" },
      { name: "keywords", label: "Keywords (comma separated)", type: "text", default: "" },
      { name: "creator", label: "Creator", type: "text", default: "" },
      { name: "clear", label: "Clear all metadata instead", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const doc = await loadPdf(file);
      if (bool(ctx, "clear")) {
        doc.setTitle("");
        doc.setAuthor("");
        doc.setSubject("");
        doc.setKeywords([]);
        doc.setCreator("");
        doc.setProducer("");
      } else {
        if (str(ctx, "title")) doc.setTitle(str(ctx, "title"));
        if (str(ctx, "author")) doc.setAuthor(str(ctx, "author"));
        if (str(ctx, "subject")) doc.setSubject(str(ctx, "subject"));
        if (str(ctx, "keywords"))
          doc.setKeywords(str(ctx, "keywords").split(",").map((k) => k.trim()).filter(Boolean));
        if (str(ctx, "creator")) doc.setCreator(str(ctx, "creator"));
      }
      doc.setModificationDate(new Date());
      return [await savePdf(doc, `${baseName(file.name)}-metadata.pdf`)];
    },
  },

  /* ------------------------------------------------------------------ security */
  protect: {
    accept: PDF,
    fields: [
      { name: "password", label: "Password", type: "password", default: "" },
      { name: "owner", label: "Owner password (optional)", type: "password", default: "" },
    ],
    run: async (ctx) => {
      const password = str(ctx, "password");
      if (!password) throw new Error("Enter a password.");
      return [await protectOne(first(ctx), password, str(ctx, "owner"))];
    },
  },

  unlock: {
    accept: PDF,
    fields: [{ name: "password", label: "Current password", type: "password", default: "" }],
    run: async (ctx) => [await unlockOne(first(ctx), str(ctx, "password"))],
  },

  redact: {
    accept: PDF,
    fields: [
      {
        name: "terms",
        label: "Words or phrases to redact",
        type: "textarea",
        placeholder: "john@example.com\nAccount 1234",
        default: "",
      },
      { name: "caseSensitive", label: "Match case", type: "checkbox", default: false },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const terms = str(ctx, "terms")
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean);
      if (terms.length === 0) throw new Error("Enter at least one word or phrase to redact.");
      const caseSensitive = bool(ctx, "caseSensitive");
      const src = await getPdfJsDoc(file);
      const out = await PDFDocument.create();
      for (let i = 1; i <= src.numPages; i += 1) {
        ctx.progress(`Redacting page ${i} of ${src.numPages}…`);
        ctx.progressPercent?.(Math.round(((i - 1) / Math.max(1, src.numPages)) * 90));
        throwIfAborted(ctx.signal);
        await yieldToMain();
        const page = await src.getPage(i);
        const scale = 2;
        const canvas = await renderPageToCanvas(page, scale);
        const ctx2d = canvas.getContext("2d");
        const content = await page.getTextContent();
        const viewport = page.getViewport({ scale });
        if (ctx2d) {
          ctx2d.fillStyle = "#000000";
          for (const raw of content.items) {
            const item = raw as { str: string; width: number; height: number; transform: number[] };
            if (!item.str) continue;
            const haystack = caseSensitive ? item.str : item.str.toLowerCase();
            const hit = terms.some((term) =>
              haystack.includes(caseSensitive ? term : term.toLowerCase()),
            );
            if (!hit) continue;
            const x = (item.transform[4] ?? 0) * scale;
            const y = viewport.height - (item.transform[5] ?? 0) * scale;
            const w = (item.width || 10) * scale;
            const h = Math.max((item.height || 10) * scale, 8);
            ctx2d.fillRect(x - 1, y - h, w + 2, h + 3);
          }
        }
        const jpeg = await canvasToJpeg(canvas, 0.92);
        const image = await out.embedJpg(await bytesOf(jpeg));
        const base = page.getViewport({ scale: 1 });
        const newPage = out.addPage([base.width, base.height]);
        newPage.drawImage(image, { x: 0, y: 0, width: base.width, height: base.height });
      }
      return [await savePdf(out, `${baseName(file.name)}-redacted.pdf`)];
    },
  },

  /* -------------------------------------------------------------- convert → PDF */
  "jpg-to-pdf": {
    accept: IMAGES,
    multiple: true,
    uploadLabel: "Select images",
    fields: [
      {
        name: "pageSize",
        label: "Page size",
        type: "select",
        default: "a4",
        options: [
          { value: "a4", label: "A4" },
          { value: "fit", label: "Fit to image" },
        ],
      },
      {
        name: "orientation",
        label: "Orientation",
        type: "select",
        default: "portrait",
        options: [
          { value: "portrait", label: "Portrait" },
          { value: "landscape", label: "Landscape" },
          { value: "match-first", label: "Match first photo with all other" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      if (ctx.files.length === 0) throw new Error("Choose at least one image.");
      const doc = await imagesToPdf(ctx.files, {
        pageSize: str(ctx, "pageSize", "a4"),
        orientation: str(ctx, "orientation", "portrait"),
        matchFirst: bool(ctx, "matchFirst"),
        margin: 24,
        progress: ctx.progress,
      });
      return [await savePdf(doc, "images.pdf")];
    },
  },

  "word-to-pdf": {
    processing: "server",
    accept: ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    fields: [
      {
        name: "fidelity",
        label: "Conversion mode",
        type: "select",
        default: "high",
        options: [
          { value: "high", label: "High fidelity (recommended)" },
          { value: "standard", label: "Standard" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf/office-to-pdf",
          file,
          ctx.progress,
          { fidelity: str(ctx, "fidelity", "high") },
        ),
      ];
    },
  },

  "excel-to-pdf": {
    processing: "server",
    accept: ".xls,.xlsx",
    fields: [
      {
        name: "layout",
        label: "Sheet layout",
        type: "select",
        default: "auto",
        options: [
          { value: "auto", label: "Auto-fit sheets" },
          { value: "wide", label: "Wide / landscape" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf/office-to-pdf",
          file,
          ctx.progress,
          { layout: str(ctx, "layout", "auto") },
        ),
      ];
    },
  },

  "powerpoint-to-pdf": {
    processing: "server",
    accept: ".ppt,.pptx",
    fields: [
      {
        name: "fidelity",
        label: "Slide fidelity",
        type: "select",
        default: "high",
        options: [
          { value: "high", label: "Preserve slide layout" },
          { value: "standard", label: "Standard" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf/office-to-pdf",
          file,
          ctx.progress,
          { fidelity: str(ctx, "fidelity", "high") },
        ),
      ];
    },
  },

  "html-to-pdf": {
    processing: "server",
    accept: ".html,.htm,text/html",
    fields: [
      {
        name: "html",
        label: "Or paste HTML",
        type: "textarea",
        default: "",
        placeholder: "<h1>Title</h1><p>Body…</p>",
        help: "",
      },
    ],
    run: async (ctx) => {
      const pasted = str(ctx, "html").trim();
      const file = ctx.files[0];
      const source = pasted || (file ? await file.text() : "");
      if (!source) throw new Error("Upload an HTML file or paste some HTML.");

      const fileName = file
        ? baseName(file.name)
        : "html-document";

      const formResponse = await fetch(`${PDF_API_BASE_URL}/api/pdf/html-to-pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          html: source,
          fileName,
        }),
      });

      if (!formResponse.ok) {
        let message = `HTML to PDF failed (HTTP ${formResponse.status}).`;
        try {
          const payload = (await formResponse.json()) as { error?: string };
          if (payload?.error) message = payload.error;
        } catch {
          // Keep fallback message.
        }
        throw new Error(message);
      }

      const blob = await formResponse.blob();
      return [
        {
          name: `${fileName}.pdf`,
          blob,
        },
      ];
    },
  },

  /* ------------------------------------------------------------ convert ← PDF */
  "pdf-to-jpg": {
    processing: "server",
    accept: PDF,
    fields: [
      {
        name: "dpi",
        label: "Quality",
        type: "select",
        default: "150",
        options: [
          { value: "72", label: "Screen (72 dpi)" },
          { value: "150", label: "High (150 dpi)" },
          { value: "216", label: "Print (216 dpi)" },
        ],
      },
      {
        name: "pages",
        label: "Pages",
        type: "text",
        placeholder: "all, e.g. 1-3,5",
        default: "",
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf-to-jpg",
          file,
          ctx.progress,
          {
            dpi: str(ctx, "dpi", "150"),
            pages: str(ctx, "pages", ""),
          },
        ),
      ];
    },
  },

  "pdf-to-text": {
    accept: PDF,
    fields: [
      { name: "breaks", label: "Add page separators", type: "checkbox", default: true },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      const pages = await extractText(file);
      const parts = pages.map((page) =>
        `${bool(ctx, "breaks") ? `--- Page ${page.page} ---\n` : ""}${page.lines.join("\n")}`,
      );
      const text = parts.join("\n\n");
      return [
        {
          name: `${baseName(file.name)}.txt`,
          blob: new Blob([text], { type: "text/plain;charset=utf-8" }),
        },
      ];
    },
  },

  "pdf-to-word": {
    processing: "server",
    accept: PDF,
    fields: [
      {
        name: "quality",
        label: "Conversion style",
        type: "select",
        default: "layout",
        options: [
          { value: "layout", label: "Preserve layout (recommended)" },
          { value: "text", label: "Clean editable text" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf-to-word",
          file,
          ctx.progress,
          { quality: str(ctx, "quality", "layout") },
        ),
      ];
    },
  },

  "pdf-to-excel": {
    processing: "server",
    accept: PDF,
    fields: [
      {
        name: "mode",
        label: "Extraction mode",
        type: "select",
        default: "tables",
        options: [
          { value: "tables", label: "Best effort tables" },
          { value: "text", label: "Page text" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf-to-excel",
          file,
          ctx.progress,
          { mode: str(ctx, "mode", "tables") },
        ),
      ];
    },
  },

  "pdf-to-powerpoint": {
    processing: "server",
    accept: PDF,
    fields: [
      {
        name: "mode",
        label: "Conversion mode",
        type: "select",
        default: "layout",
        options: [
          { value: "layout", label: "Preserve page layout" },
          { value: "editable", label: "Editable text-first" },
        ],
        help: "",
      },
    ],
    run: async (ctx) => {
      const file = first(ctx);
      return [
        await runBackendConversion(
          "/api/pdf-to-powerpoint",
          file,
          ctx.progress,
          { mode: str(ctx, "mode", "layout") },
        ),
      ];
    },
  },

  /* --------------------------------------------------------------------- batch */
  "batch-compress": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    fields: [
      {
        name: "level",
        label: "Compression level",
        type: "select",
        default: "medium",
        options: [
          { value: "low", label: "Light — best quality" },
          { value: "medium", label: "Recommended" },
          { value: "high", label: "Strong — smallest file" },
        ],
      },
      { name: "grayscale", label: "Convert to grayscale", type: "checkbox", default: false },
    ],
    run: (ctx) => batch(ctx, (file) => compressOne(ctx, file), "compressed-pdfs.zip"),
  },

  "batch-protect": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    fields: [{ name: "password", label: "Password", type: "password", default: "" }],
    run: (ctx) => {
      const password = str(ctx, "password");
      if (!password) throw new Error("Enter a password.");
      return batch(ctx, (file) => protectOne(file, password, password), "protected-pdfs.zip");
    },
  },

  "batch-unlock": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    fields: [{ name: "password", label: "Password", type: "password", default: "" }],
    run: (ctx) => batch(ctx, (file) => unlockOne(file, str(ctx, "password")), "unlocked-pdfs.zip"),
  },

  "batch-watermark": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    fields: watermarkFields,
    run: (ctx) =>
      batch(
        ctx,
        async (file) => {
          const text = str(ctx, "text", "CONFIDENTIAL");
          const { doc } = await stampText(ctx, {
            file,
            text: () => text,
            size: num(ctx, "size", 60),
            color: str(ctx, "color", "#7c3aed"),
            opacity: num(ctx, "opacity", 0.18),
            position: "center",
            rotate: num(ctx, "angle", 45),
            pagesInput: str(ctx, "pages"),
          });
          return savePdf(doc, `${baseName(file.name)}-watermarked.pdf`);
        },
        "watermarked-pdfs.zip",
      ),
  },

  "batch-header-footer": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    fields: headerFooterFields,
    run: (ctx) => batch(ctx, (file) => applyHeaderFooter(ctx, file), "header-footer-pdfs.zip"),
  },

  "batch-repair": {
    accept: PDF,
    multiple: true,
    uploadLabel: "Select PDFs",
    run: (ctx) => batch(ctx, (file) => repairOne(file), "repaired-pdfs.zip"),
  },
};

export function getToolImpl(slug: string): ToolImpl | undefined {
  return toolImpls[slug];
}
