package com.pdfverse.app;

import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Receives files shared or opened into PDFVerse via Android
 * ACTION_SEND / ACTION_SEND_MULTIPLE / ACTION_VIEW and exposes them to the WebView.
 */
@CapacitorPlugin(name = "PDFVerseShareTarget")
public class ShareTargetPlugin extends Plugin {

  private static final List<JSObject> pendingFiles = new ArrayList<>();
  private static ShareTargetPlugin activeInstance;

  @Override
  public void load() {
    super.load();
    activeInstance = this;
  }

  @Override
  protected void handleOnDestroy() {
    if (activeInstance == this) {
      activeInstance = null;
    }
    super.handleOnDestroy();
  }

  public static void enqueueFiles(List<JSObject> files) {
    if (files == null || files.isEmpty()) return;
    synchronized (pendingFiles) {
      pendingFiles.clear();
      pendingFiles.addAll(files);
    }
    ShareTargetPlugin inst = activeInstance;
    if (inst != null) {
      JSObject payload = new JSObject();
      payload.put("count", files.size());
      inst.notifyListeners("shareTargetReceived", payload);
    }
  }

  @PluginMethod
  public void getPendingFiles(PluginCall call) {
    JSArray arr = new JSArray();
    synchronized (pendingFiles) {
      for (JSObject item : pendingFiles) {
        arr.put(item);
      }
    }
    JSObject ret = new JSObject();
    ret.put("files", arr);
    call.resolve(ret);
  }

  @PluginMethod
  public void consumePendingFiles(PluginCall call) {
    JSArray arr = new JSArray();
    synchronized (pendingFiles) {
      for (JSObject item : pendingFiles) {
        arr.put(item);
      }
      pendingFiles.clear();
    }
    JSObject ret = new JSObject();
    ret.put("files", arr);
    call.resolve(ret);
  }

  @PluginMethod
  public void readFileBase64(PluginCall call) {
    String path = call.getString("path");
    if (path == null || path.trim().isEmpty()) {
      call.reject("Missing file path");
      return;
    }

    new Thread(() -> {
      try {
        File inboxDir = new File(getContext().getCacheDir(), "shared_inbox").getCanonicalFile();
        File target = new File(path).getCanonicalFile();
        if (!target.getPath().startsWith(inboxDir.getPath() + File.separator)) {
          call.reject("Access denied: file is outside shared inbox");
          return;
        }
        if (!target.exists() || !target.isFile()) {
          call.reject("Shared file no longer exists");
          return;
        }

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (FileInputStream fis = new FileInputStream(target)) {
          byte[] buf = new byte[65536];
          int n;
          while ((n = fis.read(buf)) != -1) {
            baos.write(buf, 0, n);
          }
        }

        JSObject ret = new JSObject();
        ret.put("base64", Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP));
        ret.put("size", target.length());
        call.resolve(ret);
      } catch (Exception e) {
        call.reject("Failed to read shared file: " + e.getMessage());
      }
    }, "PDFVerseShareRead").start();
  }
}
