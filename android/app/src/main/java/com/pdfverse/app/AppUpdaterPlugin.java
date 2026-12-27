package com.pdfverse.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Native APK self-updater: downloads a release APK to app cache,
 * optionally verifies its SHA-256 checksum, and launches the Android
 * package installer via FileProvider.
 */
@CapacitorPlugin(name = "PDFVerseUpdater")
public class AppUpdaterPlugin extends Plugin {

  private static String fetchExpectedSha256(String sha256Url) throws Exception {
    HttpURLConnection conn = null;
    try {
      URL url = new URL(sha256Url);
      conn = (HttpURLConnection) url.openConnection();
      conn.setInstanceFollowRedirects(true);
      conn.setConnectTimeout(10000);
      conn.setReadTimeout(15000);
      conn.setRequestProperty("User-Agent", "PDFVerse-Android-Updater/1.0");
      conn.connect();

      int code = conn.getResponseCode();
      if (code < 200 || code >= 300) {
        throw new Exception("Could not download checksum file (HTTP " + code + ")");
      }

      try (BufferedReader br = new BufferedReader(
          new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
      )) {
        String line = br.readLine();
        if (line == null) return "";
        String[] parts = line.trim().split("\\s+");
        return parts.length > 0 ? parts[0].trim().toLowerCase(Locale.US) : "";
      }
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  private static String bytesToHex(byte[] bytes) {
    char[] hexArray = "0123456789abcdef".toCharArray();
    char[] hexChars = new char[bytes.length * 2];
    for (int i = 0; i < bytes.length; i++) {
      int v = bytes[i] & 0xFF;
      hexChars[i * 2] = hexArray[v >>> 4];
      hexChars[i * 2 + 1] = hexArray[v & 0x0F];
    }
    return new String(hexChars);
  }

  @PluginMethod
  public void getInstallInfo(PluginCall call) {
    try {
      Context ctx = getContext();
      PackageManager pm = ctx.getPackageManager();
      PackageInfo info = pm.getPackageInfo(ctx.getPackageName(), 0);
      long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
          ? info.getLongVersionCode()
          : info.versionCode;

      JSObject ret = new JSObject();
      ret.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
      ret.put("versionCode", versionCode);
      ret.put("lastUpdateTime", info.lastUpdateTime);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to read install info: " + e.getMessage());
    }
  }

  @PluginMethod
  public void downloadAndInstallApk(PluginCall call) {
    String apkUrl = call.getString("url");
    if (apkUrl == null || apkUrl.trim().isEmpty()) {
      call.reject("Missing APK download URL");
      return;
    }

    final String inlineSha256 = call.getString("sha256");
    final String sha256Url = call.getString("sha256Url");

    Context ctx = getContext();
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
      Intent permIntent = new Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:" + ctx.getPackageName())
      );
      permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      ctx.startActivity(permIntent);

      JSObject ret = new JSObject();
      ret.put("needsPermission", true);
      call.resolve(ret);
      return;
    }

    new Thread(() -> {
      HttpURLConnection conn = null;
      File outFile = new File(ctx.getCacheDir(), "pdfverse-update.apk");
      try {
        if (outFile.exists()) {
          //noinspection ResultOfMethodCallIgnored
          outFile.delete();
        }

        // Resolve expected SHA-256 if provided directly or via .sha256 asset URL
        String expectedSha256 = inlineSha256 != null ? inlineSha256.trim().toLowerCase(Locale.US) : "";
        if (expectedSha256.isEmpty() && sha256Url != null && !sha256Url.trim().isEmpty()) {
          expectedSha256 = fetchExpectedSha256(sha256Url.trim());
        }

        URL url = new URL(apkUrl);
        conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(60000);
        conn.setRequestProperty("User-Agent", "PDFVerse-Android-Updater/1.0");
        conn.connect();

        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
          call.reject("Download failed with HTTP " + code);
          return;
        }

        long totalBytes = conn.getContentLengthLong();
        long downloadedBytes = 0;
        int lastPct = -1;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");

        try (InputStream in = conn.getInputStream();
             FileOutputStream out = new FileOutputStream(outFile)) {
          byte[] buf = new byte[16384];
          int read;
          while ((read = in.read(buf)) != -1) {
            out.write(buf, 0, read);
            digest.update(buf, 0, read);
            downloadedBytes += read;
            if (totalBytes > 0) {
              int pct = (int) Math.min(100, (downloadedBytes * 100) / totalBytes);
              if (pct != lastPct) {
                lastPct = pct;
                JSObject prog = new JSObject();
                prog.put("progress", pct);
                prog.put("downloadedBytes", downloadedBytes);
                prog.put("totalBytes", totalBytes);
                notifyListeners("downloadProgress", prog);
              }
            }
          }
          out.flush();
        }

        String actualSha256 = bytesToHex(digest.digest());
        if (!expectedSha256.isEmpty()) {
          if (!expectedSha256.matches("^[0-9a-f]{64}$")) {
            //noinspection ResultOfMethodCallIgnored
            outFile.delete();
            call.reject("Invalid SHA-256 checksum format from release.");
            return;
          }
          if (!actualSha256.equals(expectedSha256)) {
            //noinspection ResultOfMethodCallIgnored
            outFile.delete();
            call.reject("Security check failed: downloaded APK checksum does not match.");
            return;
          }
        }

        Uri apkUri = FileProvider.getUriForFile(
            ctx,
            ctx.getPackageName() + ".fileprovider",
            outFile
        );

        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(installIntent);

        JSObject ret = new JSObject();
        ret.put("started", true);
        ret.put("verified", !expectedSha256.isEmpty());
        call.resolve(ret);
      } catch (Exception e) {
        if (outFile.exists()) {
          //noinspection ResultOfMethodCallIgnored
          outFile.delete();
        }
        call.reject("Update failed: " + e.getMessage());
      } finally {
        if (conn != null) conn.disconnect();
      }
    }, "PDFVerseApkUpdate").start();
  }
}
