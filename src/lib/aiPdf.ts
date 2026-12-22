import { isNative } from "@/lib/native";
import { getPdfJsDoc, safelyReadFile } from "@/lib/pdf/toolkit";

const ENV_API_BASE = import.meta.env.VITE_PDF_API_BASE_URL?.trim();
export const AI_API_BASE =
  isNative() &&
  (!ENV_API_BASE ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(ENV_API_BASE))
    ? "https://api.pdfverse.site"
    : ENV_API_BASE || "https://api.pdfverse.site";

const REQUEST_TIMEOUT_MS = 120_000;
const WAKE_TIMEOUT_MS = 120_000;
const WAKE_POLL_MS = 3_000;

const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(
  AI_API_BASE,
);

function isTransportError(error: unknown) {
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError") ||
    (error instanceof Error && error.message.toLowerCase().includes("fetch"))
  );
}

async function wakeBackend() {
  if (isLocalApi) {
    try {
      const response = await fetch(`${AI_API_BASE}/health`, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(3_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  const deadline = Date.now() + WAKE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${AI_API_BASE}/health`, {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(35_000),
      });
      if (response.ok) return true;
    } catch {
      // Keep polling until backend wakes.
    }
    await new Promise((resolve) => setTimeout(resolve, WAKE_POLL_MS));
  }
  return false;
}

export async function postAiJson<T = Record<string, unknown>>(
  path: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const url = `${AI_API_BASE}${path}`;
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (!isTransportError(error)) throw error;
    if (!(await wakeBackend())) {
      throw new Error(
        "AI server is unavailable right now. Please try again in a moment.",
      );
    }
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  const data = (await response.json().catch(() => ({}))) as T & {
    success?: boolean;
    error?: string;
  };

  if (!response.ok || data?.success === false) {
    throw new Error(data?.error || `AI request failed (${response.status}).`);
  }

  return data;
}

export type ExtractedPdfPage = {
  page: number;
  width: number;
  height: number;
  text: string;
};

export type ExtractedPdfText = {
  pageCount: number;
  pages: ExtractedPdfPage[];
  fullText: string;
};

export async function extractPdfPagesText(
  file: File,
  options?: { maxPages?: number; onProgress?: (done: number, total: number) => void },
): Promise<ExtractedPdfText> {
  const bytes = await safelyReadFile(file);
  const doc = await getPdfJsDoc(bytes);
  const pageCount = doc.numPages;
  const limit = options?.maxPages
    ? Math.min(pageCount, options.maxPages)
    : pageCount;

  const pages: ExtractedPdfPage[] = [];

  for (let pageNum = 1; pageNum <= limit; pageNum += 1) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    const lines: string[] = [];
    let currentLine = "";
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!("str" in item)) continue;
      const str = String(item.str || "");
      const y = Array.isArray(item.transform) ? item.transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        currentLine += (currentLine && str && !currentLine.endsWith(" ") && !str.startsWith(" ") ? " " : "") + str;
      }

      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = "";
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.trim()) lines.push(currentLine.trim());

    pages.push({
      page: pageNum,
      width: viewport.width,
      height: viewport.height,
      text: lines.join("\n").trim(),
    });

    options?.onProgress?.(pageNum, limit);
  }

  const fullText = pages
    .filter((p) => p.text)
    .map((p) => `[Page ${p.page}]\n${p.text}`)
    .join("\n\n");

  return { pageCount, pages, fullText };
}

export const AI_LANGUAGES = [
  "English",
  "Hindi",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Italian",
  "Dutch",
  "Russian",
  "Japanese",
  "Korean",
  "Chinese (Simplified)",
  "Arabic",
  "Turkish",
  "Indonesian",
  "Marathi",
  "Bengali",
  "Tamil",
  "Telugu",
];
