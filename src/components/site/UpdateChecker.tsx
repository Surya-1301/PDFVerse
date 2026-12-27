import { useEffect, useState } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Download, RefreshCw, ShieldCheck, X } from "lucide-react";
import { isNative, openExternal } from "@/lib/native";

const REPO = "Surya-1301/PDFVerse";
const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const DISMISSED_KEY = "pv-update-dismissed-tag";

type PDFVerseUpdaterPlugin = {
  getInstallInfo(): Promise<{
    versionName: string;
    versionCode: number;
    lastUpdateTime: number;
  }>;
  downloadAndInstallApk(options: {
    url: string;
    sha256?: string;
    sha256Url?: string;
  }): Promise<{
    needsPermission?: boolean;
    started?: boolean;
    verified?: boolean;
  }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (data: {
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
    }) => void,
  ): Promise<PluginListenerHandle>;
};

const PDFVerseUpdater =
  registerPlugin<PDFVerseUpdaterPlugin>("PDFVerseUpdater");

type ReleaseInfo = {
  tag: string;
  version: string;
  currentVersion: string;
  apkUrl: string;
  sha256Url?: string;
  apkName: string;
  apkSize: number;
  updatedAt: string;
  notes: string;
};

function parseVersionParts(raw: string): number[] {
  return String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

function compareVersions(latest: string, current: string): number {
  const a = parseVersionParts(latest);
  const b = parseVersionParts(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

function formatUpdatedAt(iso: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateChecker() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isNative() || Capacitor.getPlatform() !== "android") return;

    let cancelled = false;

    (async () => {
      try {
        const appInfo = await App.getInfo();
        let currentVersion = appInfo.version || "1.0.0";
        let installedAtMs = 0;

        try {
          const installInfo = await PDFVerseUpdater.getInstallInfo();
          if (installInfo?.versionName) currentVersion = installInfo.versionName;
          if (typeof installInfo?.lastUpdateTime === "number") {
            installedAtMs = installInfo.lastUpdateTime;
          }
        } catch {
          // Older APKs without getInstallInfo() fall back to version comparison only.
        }

        const res = await fetch(GITHUB_LATEST_RELEASE_API, {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;

        const data = (await res.json()) as {
          tag_name?: string;
          body?: string;
          draft?: boolean;
          prerelease?: boolean;
          assets?: Array<{
            name?: string;
            size?: number;
            updated_at?: string;
            browser_download_url?: string;
          }>;
        };

        if (!data || data.draft || data.prerelease) return;

        const tag = (data.tag_name || "").trim();
        if (!tag) return;

        const assets = data.assets || [];
        const apkAsset = assets.find(
          (a) =>
            a.name?.toLowerCase().endsWith(".apk") &&
            Boolean(a.browser_download_url),
        );
        if (!apkAsset?.browser_download_url || cancelled) return;

        const shaAsset = assets.find(
          (a) =>
            a.name?.toLowerCase() === `${(apkAsset.name || "").toLowerCase()}.sha256` &&
            Boolean(a.browser_download_url),
        ) || assets.find(
          (a) =>
            a.name?.toLowerCase().endsWith(".sha256") &&
            Boolean(a.browser_download_url),
        );

        const cmp = compareVersions(tag, currentVersion);
        const assetUpdatedAt = (apkAsset.updated_at || "").trim();
        const assetUpdatedAtMs = assetUpdatedAt ? Date.parse(assetUpdatedAt) : 0;
        const isSameVersionNewerAsset =
          cmp === 0 &&
          installedAtMs > 0 &&
          Number.isFinite(assetUpdatedAtMs) &&
          assetUpdatedAtMs > installedAtMs;

        if (!isNewerVersion(tag, currentVersion) && !isSameVersionNewerAsset) {
          return;
        }

        const dismissKey = `${tag}@${assetUpdatedAt || "initial"}`;
        try {
          if (localStorage.getItem(DISMISSED_KEY) === dismissKey) return;
        } catch {
          // Ignore storage errors.
        }

        setRelease({
          tag,
          version: tag.replace(/^v/i, ""),
          currentVersion: currentVersion.replace(/^v/i, ""),
          apkUrl: apkAsset.browser_download_url,
          sha256Url: shaAsset?.browser_download_url,
          apkName: apkAsset.name || `Pdfverse-${tag}.apk`,
          apkSize: apkAsset.size || 0,
          updatedAt: assetUpdatedAt,
          notes: (data.body || "").trim(),
        });
      } catch {
        // Silent fail on network/offline startup
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Intercept Android hardware back button to close the modal
  useEffect(() => {
    if (!release || dismissed) return;
    const onBack = (e: Event) => {
      if (updating) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      handleDismiss();
    };
    window.addEventListener("pdfverse:android-back", onBack);
    return () => window.removeEventListener("pdfverse:android-back", onBack);
  });

  function handleDismiss() {
    if (release) {
      const dismissKey = `${release.tag}@${release.updatedAt || "initial"}`;
      try {
        localStorage.setItem(DISMISSED_KEY, dismissKey);
      } catch {
        // Ignore storage errors.
      }
    }
    setDismissed(true);
  }

  async function handleUpdate() {
    if (!release || updating) return;
    setError("");
    setStatusNote("");
    setUpdating(true);
    setProgress(0);

    let listener: PluginListenerHandle | null = null;
    try {
      listener = await PDFVerseUpdater.addListener(
        "downloadProgress",
        (ev) => {
          setProgress(ev.progress);
        },
      );

      const res = await PDFVerseUpdater.downloadAndInstallApk({
        url: release.apkUrl,
        sha256Url: release.sha256Url,
      });

      if (res?.needsPermission) {
        setStatusNote(
          'Enable "Allow from this source" in Settings, then tap Update Now again.',
        );
        setProgress(null);
      } else if (res?.started) {
        setStatusNote(
          res.verified
            ? "Checksum verified. Installer opened — tap Install to update."
            : "Installer opened. Tap Install to complete the update.",
        );
        setProgress(100);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/not implemented/i.test(msg) || /UNIMPLEMENTED/i.test(msg)) {
        // Older APKs without the native updater plugin fall back to browser download.
        await openExternal(release.apkUrl);
        setStatusNote("Opened APK download in your browser.");
        setProgress(null);
      } else {
        setError(msg || "Failed to download APK update.");
        setProgress(null);
      }
    } finally {
      setUpdating(false);
      if (listener) {
        await listener.remove().catch(() => {});
      }
    }
  }

  if (!release || dismissed) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Update available v${release.version}`}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center"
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
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold" style={{ color: "var(--text-1)" }}>
                Update Available (v{release.version})
              </h2>
              <p className="text-xs" style={{ color: "var(--text-2)" }}>
                Current: v{release.currentVersion}
                {release.apkSize ? ` • ${formatMb(release.apkSize)}` : ""}
                {release.updatedAt && formatUpdatedAt(release.updatedAt)
                  ? ` • Updated ${formatUpdatedAt(release.updatedAt)}`
                  : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            disabled={updating}
            className="rounded-lg p-1.5 transition hover:opacity-80 disabled:opacity-40"
            style={{ color: "var(--text-2)" }}
            aria-label="Close update dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {release.sha256Url ? (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            SHA-256 verification enabled
          </div>
        ) : null}

        {release.notes ? (
          <div
            className="mt-3 max-h-36 overflow-y-auto whitespace-pre-line rounded-xl p-3 text-xs leading-relaxed"
            style={{
              background: "color-mix(in srgb, var(--text-1) 6%, transparent)",
              color: "var(--text-2)",
            }}
          >
            {release.notes}
          </div>
        ) : null}

        {progress !== null ? (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs" style={{ color: "var(--text-2)" }}>
              <span>Downloading APK...</span>
              <span>{progress}%</span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ background: "color-mix(in srgb, var(--text-1) 12%, transparent)" }}
            >
              <div
                className="h-full transition-all duration-150"
                style={{ width: `${progress}%`, background: "var(--accent)" }}
              />
            </div>
          </div>
        ) : null}

        {statusNote ? (
          <p className="mt-3 text-xs font-medium" style={{ color: "var(--accent)" }}>
            {statusNote}
          </p>
        ) : null}

        {error ? (
          <p className="mt-3 text-xs font-medium" style={{ color: "var(--destructive)" }}>
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            onClick={handleDismiss}
            disabled={updating}
            className="flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium transition hover:opacity-80 disabled:opacity-40"
            style={{
              borderColor: "var(--glass-border)",
              color: "var(--text-2)",
              background: "color-mix(in srgb, var(--text-1) 4%, transparent)",
            }}
          >
            Later
          </button>
          <button
            type="button"
            onClick={() => {
              void handleUpdate();
            }}
            disabled={updating}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            style={{ background: "var(--accent)" }}
          >
            <Download className="h-4 w-4" />
            {updating ? "Downloading..." : "Update Now"}
          </button>
        </div>
      </div>
    </div>
  );
}
