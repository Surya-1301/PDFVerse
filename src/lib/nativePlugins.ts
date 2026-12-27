import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type PDFVerseUpdaterPlugin = {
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

export type SharedFileMeta = {
  name: string;
  size: number;
  mimeType: string;
  path: string;
};

export type PDFVerseShareTargetPlugin = {
  consumePendingFiles(): Promise<{ files: SharedFileMeta[] }>;
  readFileBase64(options: { path: string }): Promise<{ base64: string; size: number }>;
  addListener(
    eventName: "shareTargetReceived",
    listenerFunc: (data: { count: number }) => void,
  ): Promise<PluginListenerHandle>;
};

const pluginCache = ((globalThis as { __pdfversePlugins?: Record<string, unknown> })
  .__pdfversePlugins ??= {});

function getOrRegisterPlugin<T>(name: string): T {
  if (!pluginCache[name]) {
    pluginCache[name] = registerPlugin<T>(name);
  }
  return pluginCache[name] as T;
}

export const PDFVerseUpdater =
  getOrRegisterPlugin<PDFVerseUpdaterPlugin>("PDFVerseUpdater");

export const PDFVerseShareTarget =
  getOrRegisterPlugin<PDFVerseShareTargetPlugin>("PDFVerseShareTarget");
