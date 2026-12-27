import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { FileText, Image as ImageIcon, Layers, PenLine, X } from "lucide-react";
import { isNative } from "@/lib/native";
import { storePdfForEditor } from "@/lib/pdfEditorLaunch";

type SharedFileMeta = {
  name: string;
  size: number;
  mimeType: string;
  path: string;
};

type PDFVerseShareTargetPlugin = {
  consumePendingFiles(): Promise<{ files: SharedFileMeta[] }>;
  readFileBase64(options: { path: string }): Promise<{ base64: string; size: number }>;
  addListener(
    eventName: "shareTargetReceived",
    listenerFunc: (data: { count: number }) => void,
  ): Promise<PluginListenerHandle>;
};

const ShareTarget = registerPlugin<PDFVerseShareTargetPlugin>("PDFVerseShareTarget");

function base64ToFile(base64: string, name: string, mimeType: string): File {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], name, {
    type: mimeType || "application/octet-stream",
    lastModified: Date.now(),
  });
}

function resolveDeepLinkPath(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "pdfverse:") {
      const host = parsed.hostname ? `/${parsed.hostname}` : "";
      const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
      const target = `${host}${path}${parsed.search}${parsed.hash}`;
      return target.startsWith("/") ? target : `/${target}`;
    }
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname.replace(/^www\./, "") === "pdfverse.site"
    ) {
      return `${parsed.pathname || "/"}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function NativeAppBridge() {
  const router = useRouter();
  const [sharedFiles, setSharedFiles] = useState<SharedFileMeta[]>([]);
  const [loading, setLoading] = useState(false);

  // Deep links & Hardware back button
  useEffect(() => {
    if (!isNative()) return;

    let backHandle: PluginListenerHandle | null = null;
    let urlHandle: PluginListenerHandle | null = null;

    (async () => {
      try {
        backHandle = await App.addListener("backButton", () => {
          // Give open modals and the PDF editor a chance to intercept Back
          const ev = new CustomEvent("pdfverse:android-back", { cancelable: true });
          const notCancelled = window.dispatchEvent(ev);
          if (!notCancelled) return;

          if (window.location.pathname !== "/" && window.history.length > 1) {
            window.history.back();
          } else {
            void App.exitApp();
          }
        });
      } catch {
        // Ignore if unavailable
      }

      try {
        urlHandle = await App.addListener("appUrlOpen", (event) => {
          const target = resolveDeepLinkPath(event.url);
          if (target) {
            void router.navigate({ to: target });
          }
        });
      } catch {
        // Ignore if unavailable
      }
    })();

    return () => {
      void backHandle?.remove().catch(() => {});
      void urlHandle?.remove().catch(() => {});
    };
  }, [router]);

  // OS Share Target / "Open with PDFVerse"
  useEffect(() => {
    if (!isNative() || Capacitor.getPlatform() !== "android") return;

    let active = true;
    let shareHandle: PluginListenerHandle | null = null;

    const consume = async () => {
      try {
        const res = await ShareTarget.consumePendingFiles();
        if (!active || !res?.files?.length) return;

        // If a single PDF is opened directly, load it straight into PDF Editor
        if (
          res.files.length === 1 &&
          (res.files[0].mimeType === "application/pdf" ||
            /\.pdf$/i.test(res.files[0].name))
        ) {
          await openInEditor(res.files[0]);
          return;
        }

        setSharedFiles(res.files);
      } catch {
        // Ignore on older APKs without PDFVerseShareTarget
      }
    };

    (async () => {
      await consume();
      try {
        shareHandle = await ShareTarget.addListener("shareTargetReceived", () => {
          void consume();
        });
      } catch {
        // Ignore if plugin unavailable
      }
    })();

    return () => {
      active = false;
      void shareHandle?.remove().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Intercept Android back button when share sheet is open
  useEffect(() => {
    if (sharedFiles.length === 0) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      if (!loading) setSharedFiles([]);
    };
    window.addEventListener("pdfverse:android-back", onBack);
    return () => window.removeEventListener("pdfverse:android-back", onBack);
  }, [sharedFiles.length, loading]);

  async function openInEditor(meta: SharedFileMeta) {
    setLoading(true);
    try {
      const data = await ShareTarget.readFileBase64({ path: meta.path });
      const file = base64ToFile(data.base64, meta.name, meta.mimeType || "application/pdf");
      await storePdfForEditor(file);
      setSharedFiles([]);
      if (window.location.pathname === "/pdf-editor") {
        window.dispatchEvent(new CustomEvent("pdfverse:open-shared-pdf"));
      } else {
        await router.navigate({ to: "/pdf-editor" });
      }
    } catch {
      setSharedFiles([]);
    } finally {
      setLoading(false);
    }
  }

  if (sharedFiles.length === 0) return null;

  const pdfFiles = sharedFiles.filter(
    (f) => f.mimeType === "application/pdf" || /\.pdf$/i.test(f.name),
  );
  const imageFiles = sharedFiles.filter((f) => f.mimeType.startsWith("image/"));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Open shared files"
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center"
    >
      <div
        className="apple-glass-elevated apple-pop-in w-full max-w-md rounded-2xl p-5 shadow-2xl"
        style={{
          color: "var(--text-1)",
          borderColor: "var(--glass-border)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                background: "var(--accent-light)",
                color: "var(--accent)",
              }}
            >
              {imageFiles.length > 0 && pdfFiles.length === 0 ? (
                <ImageIcon className="h-5 w-5" />
              ) : (
                <FileText className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold" style={{ color: "var(--text-1)" }}>
                {sharedFiles.length === 1
                  ? sharedFiles[0].name
                  : `${sharedFiles.length} files received`}
              </h2>
              <p className="text-xs" style={{ color: "var(--text-2)" }}>
                Choose a tool to open these files in PDFVerse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSharedFiles([])}
            disabled={loading}
            className="rounded-lg p-1.5 transition hover:opacity-80 disabled:opacity-40"
            style={{ color: "var(--text-2)" }}
            aria-label="Close shared files dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {pdfFiles.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                void openInEditor(pdfFiles[0]);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              style={{ background: "var(--accent)" }}
            >
              <PenLine className="h-4 w-4" />
              {loading ? "Opening..." : `Edit "${pdfFiles[0].name}"`}
            </button>
          )}

          {pdfFiles.length > 1 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setSharedFiles([]);
                void router.navigate({ to: "/pdf/$slug", params: { slug: "merge" } });
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition hover:opacity-80"
              style={{
                borderColor: "var(--glass-border)",
                color: "var(--text-1)",
                background: "color-mix(in srgb, var(--text-1) 4%, transparent)",
              }}
            >
              <Layers className="h-4 w-4" />
              Go to Merge PDF
            </button>
          )}

          {imageFiles.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setSharedFiles([]);
                void router.navigate({ to: "/pdf/$slug", params: { slug: "jpg-to-pdf" } });
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
              style={{ background: "var(--accent)" }}
            >
              <ImageIcon className="h-4 w-4" />
              Go to JPG to PDF
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => setSharedFiles([])}
            className="w-full rounded-xl border px-4 py-2.5 text-sm font-medium transition hover:opacity-80 disabled:opacity-40"
            style={{
              borderColor: "var(--glass-border)",
              color: "var(--text-2)",
              background: "color-mix(in srgb, var(--text-1) 4%, transparent)",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
