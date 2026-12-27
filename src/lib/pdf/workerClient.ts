import type { PdfWorkerRequest, PdfWorkerResponse, PdfWorkerTask } from "./pdf.worker";

let nextTaskId = 1;

export type PdfWorkerOptions = {
  signal?: AbortSignal;
  onProgress?: (message: string, percent: number) => void;
};

export function canUsePdfWorker(): boolean {
  return typeof window !== "undefined" && typeof Worker !== "undefined";
}

function collectTransferables(task: PdfWorkerTask): Transferable[] {
  if (task.type === "merge") return [...task.buffers];
  return [task.buffer];
}

/**
 * Executes a heavy pdf-lib task inside a dedicated Vite Web Worker module
 * with zero-copy ArrayBuffer transfers, live progress updates, and instant
 * cancellation (terminating the worker when signal aborts).
 */
export function runPdfWorkerTask(
  task: PdfWorkerTask,
  options: PdfWorkerOptions = {},
): Promise<ArrayBuffer> {
  if (!canUsePdfWorker()) {
    return Promise.reject(new Error("Web Workers are not available in this environment."));
  }
  if (options.signal?.aborted) {
    return Promise.reject(new DOMException("Processing cancelled.", "AbortError"));
  }

  const id = nextTaskId++;
  const worker = new Worker(new URL("./pdf.worker.ts", import.meta.url), {
    type: "module",
  });

  return new Promise<ArrayBuffer>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      options.signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Processing cancelled.", "AbortError"));
    };

    options.signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
      if (settled) return;
      const msg = event.data;
      if (msg.id !== id) return;

      if (msg.type === "progress") {
        options.onProgress?.(msg.message, msg.percent);
        return;
      }

      settled = true;
      cleanup();

      if (msg.type === "result") {
        resolve(msg.buffer);
      } else {
        reject(new Error(msg.error || "PDF worker failed."));
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(err.message || "PDF worker encountered an error."));
    };

    const request: PdfWorkerRequest = { id, task };
    worker.postMessage(request, collectTransferables(task));
  });
}
