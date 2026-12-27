/// <reference lib="webworker" />
import { degrees, PDFDocument } from "pdf-lib";

export type PdfWorkerTask =
  | { type: "merge"; buffers: ArrayBuffer[] }
  | { type: "extract"; buffer: ArrayBuffer; pageIndices: number[] }
  | { type: "remove"; buffer: ArrayBuffer; pageIndices: number[] }
  | { type: "reorder"; buffer: ArrayBuffer; pageIndices: number[] }
  | { type: "rotate"; buffer: ArrayBuffer; angle: number; pageIndices?: number[] };

export type PdfWorkerRequest = {
  id: number;
  task: PdfWorkerTask;
};

export type PdfWorkerResponse =
  | { type: "progress"; id: number; message: string; percent: number }
  | { type: "result"; id: number; buffer: ArrayBuffer }
  | { type: "error"; id: number; error: string };

function postProgress(id: number, message: string, percent: number) {
  const msg: PdfWorkerResponse = { type: "progress", id, message, percent };
  self.postMessage(msg);
}

async function handleTask(id: number, task: PdfWorkerTask): Promise<ArrayBuffer> {
  if (task.type === "merge") {
    const out = await PDFDocument.create();
    const total = task.buffers.length;
    for (let i = 0; i < total; i += 1) {
      postProgress(
        id,
        `Merging file ${i + 1} of ${total}…`,
        Math.round((i / Math.max(1, total)) * 90),
      );
      const doc = await PDFDocument.load(task.buffers[i]!, { ignoreEncryption: true });
      const copied = await out.copyPages(doc, doc.getPageIndices());
      copied.forEach((p) => out.addPage(p));
    }
    postProgress(id, "Serializing merged PDF…", 95);
    const bytes = await out.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  if (task.type === "extract" || task.type === "reorder") {
    postProgress(id, "Loading PDF…", 15);
    const src = await PDFDocument.load(task.buffer, { ignoreEncryption: true });
    const out = await PDFDocument.create();
    const maxIndex = src.getPageCount() - 1;
    const valid = task.pageIndices.filter((idx) => idx >= 0 && idx <= maxIndex);
    postProgress(id, `Copying ${valid.length} page${valid.length === 1 ? "" : "s"}…`, 50);
    const copied = await out.copyPages(src, valid);
    copied.forEach((p) => out.addPage(p));
    postProgress(id, "Saving PDF…", 90);
    const bytes = await out.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  if (task.type === "remove") {
    postProgress(id, "Loading PDF…", 15);
    const src = await PDFDocument.load(task.buffer, { ignoreEncryption: true });
    const removeSet = new Set(task.pageIndices);
    const keep = src.getPageIndices().filter((idx) => !removeSet.has(idx));
    const out = await PDFDocument.create();
    postProgress(id, `Keeping ${keep.length} page${keep.length === 1 ? "" : "s"}…`, 50);
    const copied = await out.copyPages(src, keep);
    copied.forEach((p) => out.addPage(p));
    postProgress(id, "Saving PDF…", 90);
    const bytes = await out.save();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  // rotate
  postProgress(id, "Loading PDF…", 15);
  const doc = await PDFDocument.load(task.buffer, { ignoreEncryption: true });
  const pages = doc.getPages();
  const targetSet = task.pageIndices ? new Set(task.pageIndices) : null;
  for (let i = 0; i < pages.length; i += 1) {
    if (targetSet && !targetSet.has(i)) continue;
    const page = pages[i]!;
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + task.angle) % 360));
    if (i % 10 === 0) {
      postProgress(
        id,
        `Rotating page ${i + 1} of ${pages.length}…`,
        Math.round(15 + (i / Math.max(1, pages.length)) * 75),
      );
    }
  }
  postProgress(id, "Saving PDF…", 92);
  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

self.onmessage = (event: MessageEvent<PdfWorkerRequest>) => {
  const { id, task } = event.data;
  handleTask(id, task)
    .then((buffer) => {
      const msg: PdfWorkerResponse = { type: "result", id, buffer };
      self.postMessage(msg, [buffer]);
    })
    .catch((err: unknown) => {
      const msg: PdfWorkerResponse = {
        type: "error",
        id,
        error: err instanceof Error ? err.message : "PDF worker failed.",
      };
      self.postMessage(msg);
    });
};
