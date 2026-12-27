package com.pdfverse.app;

import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    public static final String CHANNEL_ID = "pdfverse_downloads_channel";

    public static void createNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "PDFVerse Downloads",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Download progress and file opening notifications");
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    public static void hideStatusBar(MainActivity activity) {
        WindowCompat.setDecorFitsSystemWindows(activity.getWindow(), false);
        WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(
            activity.getWindow(),
            activity.getWindow().getDecorView()
        );
        if (insetsController != null) {
            insetsController.hide(WindowInsetsCompat.Type.statusBars());
            insetsController.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
        }
    }

    public static void showDownloadCompleteNotification(
        Context context,
        NotificationManagerCompat notificationManager,
        int notificationId,
        Uri fileUri,
        String absoluteFilePath,
        String filename,
        String mimeType
    ) {
        int immutableFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_IMMUTABLE
            : 0;

        // Intent to open the downloaded file when tapping notification or Open action
        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
        if (mimeType != null && !mimeType.isEmpty()) {
            viewIntent.setDataAndType(fileUri, mimeType);
        } else {
            viewIntent.setDataAndType(fileUri, "application/octet-stream");
        }
        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

        PendingIntent viewPendingIntent = PendingIntent.getActivity(
            context,
            notificationId,
            viewIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );

        // Intent to delete / move downloaded file to recycle bin
        Intent deleteIntent = new Intent(context, DownloadActionReceiver.class);
        deleteIntent.setAction(DownloadActionReceiver.ACTION_DELETE);
        deleteIntent.putExtra(DownloadActionReceiver.EXTRA_NOTIFICATION_ID, notificationId);
        deleteIntent.putExtra(DownloadActionReceiver.EXTRA_FILE_URI, fileUri != null ? fileUri.toString() : "");
        deleteIntent.putExtra(DownloadActionReceiver.EXTRA_FILE_PATH, absoluteFilePath != null ? absoluteFilePath : "");
        deleteIntent.putExtra(DownloadActionReceiver.EXTRA_FILENAME, filename);

        PendingIntent deletePendingIntent = PendingIntent.getBroadcast(
            context,
            notificationId + 1,
            deleteIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | immutableFlag
        );

        try {
            NotificationCompat.Builder completeBuilder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(filename)
                .setContentText("Download complete. Tap to open.")
                .setContentIntent(viewPendingIntent)
                .setAutoCancel(true)
                .setOngoing(false)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .addAction(0, "Open", viewPendingIntent)
                .addAction(android.R.drawable.ic_menu_delete, "Delete", deletePendingIntent);

            notificationManager.notify(notificationId, completeBuilder.build());
        } catch (SecurityException ignored) {
        }
    }

    public static void saveBytesToDownloads(Context context, byte[] bytes, String filename, String mimeType) throws Exception {
        createNotificationChannel(context);
        NotificationManagerCompat notificationManager = NotificationManagerCompat.from(context);
        int notificationId = (int) (System.currentTimeMillis() & 0xfffffff);

        String safeName = (filename == null || filename.trim().isEmpty())
            ? "pdfverse_file"
            : filename.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (safeName.isEmpty()) safeName = "pdfverse_file";

        // 1. Show download progress notification in status bar
        try {
            NotificationCompat.Builder progressBuilder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle("Downloading " + safeName)
                .setContentText("Saving file...")
                .setProgress(0, 0, true)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW);

            notificationManager.notify(notificationId, progressBuilder.build());
        } catch (SecurityException ignored) {
        }

        Uri fileUri = null;
        String absoluteFilePath = null;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                if (mimeType != null && !mimeType.isEmpty()) {
                    values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                }
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                Uri uri = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream os = context.getContentResolver().openOutputStream(uri)) {
                        if (os != null) {
                            os.write(bytes);
                            os.flush();
                        }
                    }
                    fileUri = uri;
                } else {
                    throw new Exception("Could not allocate file in MediaStore Downloads");
                }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                }
                File file = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write(bytes);
                    fos.flush();
                }
                absoluteFilePath = file.getAbsolutePath();
                context.sendBroadcast(new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.fromFile(file)));
                try {
                    fileUri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
                } catch (Exception ex) {
                    fileUri = Uri.fromFile(file);
                }
            }
        } catch (Exception e) {
            try {
                notificationManager.cancel(notificationId);
            } catch (SecurityException ignored) {
            }
            throw e;
        }

        showDownloadCompleteNotification(context, notificationManager, notificationId, fileUri, absoluteFilePath, safeName, mimeType);
    }

    public class BlobDownloadInterface {
        @JavascriptInterface
        public void processBlobData(String base64Data, String filename, String mimeType) {
            new Thread(() -> {
                try {
                    byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                    saveBytesToDownloads(getApplicationContext(), bytes, filename, mimeType);
                    runOnUiThread(() -> Toast.makeText(getApplicationContext(), "Downloaded " + filename + " to Downloads", Toast.LENGTH_SHORT).show());
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(getApplicationContext(), "Failed to save file: " + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }, "PDFVerseBlobSave").start();
        }

        @JavascriptInterface
        public void requestAppPermissions() {
            runOnUiThread(() -> requestPermissionsOnFirstLaunch());
        }
    }

    public void requestPermissionsOnFirstLaunch() {
        List<String> permissions = new ArrayList<>();

        // 1. Notification permission (Android 13+ / API 33+) for download completion & alerts
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(android.Manifest.permission.POST_NOTIFICATIONS);
            }
        }

        // 2. Photos & Media access (Android 13+ / API 33+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(android.Manifest.permission.READ_MEDIA_IMAGES);
            }
            if (checkSelfPermission(android.Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(android.Manifest.permission.READ_MEDIA_VIDEO);
            }
            if (checkSelfPermission(android.Manifest.permission.READ_MEDIA_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(android.Manifest.permission.READ_MEDIA_AUDIO);
            }
            if (Build.VERSION.SDK_INT >= 34) {
                String visualSelected = "android.permission.READ_MEDIA_VISUAL_USER_SELECTED";
                if (checkSelfPermission(visualSelected) != PackageManager.PERMISSION_GRANTED) {
                    permissions.add(visualSelected);
                }
            }
        } else {
            // Android 12 and below (API <= 32)
            if (checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                permissions.add(android.Manifest.permission.READ_EXTERNAL_STORAGE);
            }
            if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q) {
                if (checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    permissions.add(android.Manifest.permission.WRITE_EXTERNAL_STORAGE);
                }
            }
        }

        if (!permissions.isEmpty()) {
            requestPermissions(permissions.toArray(new String[0]), 101);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register custom native plugins BEFORE super.onCreate() so Capacitor's bridge loads them.
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(ShareTargetPlugin.class);
        super.onCreate(savedInstanceState);

        handleShareIntent(getIntent());
        hideStatusBar(this);

        // Ask for photos, files, and notification access on app launch
        requestPermissionsOnFirstLaunch();

        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null && bridge != null) {
            wv = bridge.getWebView();
        }
        final WebView webView = wv;

        // Native download listener and blob downloader for Android WebView
        if (webView != null) {
            webView.addJavascriptInterface(new BlobDownloadInterface(), "PDFVerseBlobDownloader");

            webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                try {
                    if (url == null || url.isEmpty()) return;

                    // Handle blob: URIs by fetching in WebView and streaming base64 to Java (JSON-escaped)
                    if (url.startsWith("blob:")) {
                        String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        if (filename == null || filename.isEmpty() || filename.endsWith(".bin")) {
                            filename = "pdfverse_file.pdf";
                        }
                        String finalSafeFilename = filename;
                        String finalMimeType = mimetype != null && !mimetype.isEmpty()
                            ? mimetype
                            : "application/octet-stream";

                        String js = "(function(){" +
                            "fetch(" + JSONObject.quote(url) + ")" +
                            ".then(function(r){ return r.arrayBuffer(); })" +
                            ".then(function(buf){" +
                            "  var bytes = new Uint8Array(buf);" +
                            "  var binary = '';" +
                            "  var len = bytes.byteLength;" +
                            "  var chunkSize = 8192;" +
                            "  for (var i = 0; i < len; i += chunkSize) {" +
                            "    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunkSize, len)));" +
                            "  }" +
                            "  var b64 = btoa(binary);" +
                            "  if (window.PDFVerseBlobDownloader) {" +
                            "    window.PDFVerseBlobDownloader.processBlobData(b64, " + JSONObject.quote(finalSafeFilename) + ", " + JSONObject.quote(finalMimeType) + ");" +
                            "  }" +
                            "}).catch(function(err){" +
                            "  console.error('Blob download failed', err);" +
                            "});" +
                            "})();";

                        webView.post(() -> webView.evaluateJavascript(js, null));
                        return;
                    }

                    // Handle data: URIs on a background thread (supports base64 and URL-encoded payloads)
                    if (url.startsWith("data:")) {
                        int comma = url.indexOf(',');
                        if (comma != -1) {
                            String meta = url.substring(5, comma);
                            String payload = url.substring(comma + 1);
                            boolean isBase64 = meta.toLowerCase(Locale.US).contains(";base64");
                            String parsedMime = mimetype;
                            if (parsedMime == null || parsedMime.isEmpty()) {
                                String[] parts = meta.split(";");
                                parsedMime = (parts.length > 0 && !parts[0].isEmpty())
                                    ? parts[0]
                                    : "application/octet-stream";
                            }
                            String guessed = URLUtil.guessFileName(url, contentDisposition, parsedMime);
                            final String finalFilename = (guessed == null || guessed.isEmpty() || guessed.endsWith(".bin"))
                                ? "pdfverse_file"
                                : guessed;
                            final String finalMime = parsedMime;
                            new Thread(() -> {
                                try {
                                    byte[] bytes = isBase64
                                        ? Base64.decode(payload, Base64.DEFAULT)
                                        : URLDecoder.decode(payload, "UTF-8").getBytes(StandardCharsets.UTF_8);
                                    saveBytesToDownloads(getApplicationContext(), bytes, finalFilename, finalMime);
                                    runOnUiThread(() -> Toast.makeText(getApplicationContext(), "Downloaded " + finalFilename + " to Downloads", Toast.LENGTH_SHORT).show());
                                } catch (Exception e) {
                                    runOnUiThread(() -> Toast.makeText(getApplicationContext(), "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show());
                                }
                            }, "PDFVerseDataSave").start();
                        }
                        return;
                    }

                    // Handle standard HTTP and HTTPS URLs via system DownloadManager
                    if (url.startsWith("http://") || url.startsWith("https://")) {
                        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                        if (mimetype != null && !mimetype.isEmpty()) {
                            request.setMimeType(mimetype);
                        }
                        String cookies = CookieManager.getInstance().getCookie(url);
                        if (cookies != null) {
                            request.addRequestHeader("cookie", cookies);
                        }
                        if (userAgent != null) {
                            request.addRequestHeader("User-Agent", userAgent);
                        }
                        request.setDescription("Downloading file...");
                        String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        request.setTitle(filename);
                        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

                        DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(request);
                            Toast.makeText(getApplicationContext(), "Downloading " + filename + "...", Toast.LENGTH_SHORT).show();
                        }
                    } else {
                        Toast.makeText(getApplicationContext(), "Unsupported download URL scheme", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(getApplicationContext(), "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        final List<Uri> uris = new ArrayList<>();

        if (Intent.ACTION_SEND.equals(action)) {
            Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                : intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (uri != null) uris.add(uri);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri.class)
                : intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        } else if (Intent.ACTION_VIEW.equals(action)) {
            Uri dataUri = intent.getData();
            if (dataUri != null) {
                String scheme = dataUri.getScheme();
                if ("content".equalsIgnoreCase(scheme) || "file".equalsIgnoreCase(scheme)) {
                    uris.add(dataUri);
                }
            }
        } else {
            return;
        }

        if (uris.isEmpty()) return;

        final Context ctx = getApplicationContext();
        new Thread(() -> {
            File inboxDir = new File(ctx.getCacheDir(), "shared_inbox");
            if (!inboxDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                inboxDir.mkdirs();
            }
            // Clean up older shared files from previous share sessions
            File[] oldFiles = inboxDir.listFiles();
            if (oldFiles != null) {
                for (File old : oldFiles) {
                    //noinspection ResultOfMethodCallIgnored
                    old.delete();
                }
            }

            List<JSObject> items = new ArrayList<>();
            for (int i = 0; i < uris.size(); i++) {
                Uri uri = uris.get(i);
                try {
                    String name = null;
                    try (Cursor cursor = ctx.getContentResolver().query(
                        uri,
                        new String[]{OpenableColumns.DISPLAY_NAME},
                        null,
                        null,
                        null
                    )) {
                        if (cursor != null && cursor.moveToFirst()) {
                            int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                            if (idx >= 0) name = cursor.getString(idx);
                        }
                    } catch (Exception ignored) {
                    }

                    if (name == null || name.trim().isEmpty()) {
                        String lastSeg = uri.getLastPathSegment();
                        name = (lastSeg != null && !lastSeg.trim().isEmpty())
                            ? lastSeg
                            : "shared_file_" + (i + 1) + ".pdf";
                    }
                    String safeName = name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
                    if (safeName.isEmpty()) safeName = "shared_file_" + (i + 1) + ".pdf";

                    String mimeType = ctx.getContentResolver().getType(uri);
                    if (mimeType == null || mimeType.isEmpty()) {
                        mimeType = safeName.toLowerCase(Locale.US).endsWith(".pdf")
                            ? "application/pdf"
                            : "application/octet-stream";
                    }

                    File dest = new File(inboxDir, System.currentTimeMillis() + "_" + i + "_" + safeName);
                    long totalWritten = 0;
                    try (InputStream is = ctx.getContentResolver().openInputStream(uri);
                         OutputStream os = new FileOutputStream(dest)) {
                        if (is == null) continue;
                        byte[] buf = new byte[131072];
                        int n;
                        while ((n = is.read(buf)) != -1) {
                            os.write(buf, 0, n);
                            totalWritten += n;
                        }
                        os.flush();
                    }

                    JSObject obj = new JSObject();
                    obj.put("name", safeName);
                    obj.put("size", totalWritten);
                    obj.put("mimeType", mimeType);
                    obj.put("path", dest.getAbsolutePath());
                    items.add(obj);
                } catch (Exception ignored) {
                }
            }

            if (!items.isEmpty()) {
                ShareTargetPlugin.enqueueFiles(items);
            }
        }, "PDFVerseShareTargetCopy").start();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideStatusBar(this);
        }
    }
}
