package com.handsome.ptphone;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdate")
public class ApkUpdatePlugin extends Plugin {
    private static final String TAG = "ApkUpdate";
    private static final String APK_NAME = "pt-phone-update.apk";
    private static final int MAX_REDIRECTS = 5;
    private static final int MAX_ATTEMPTS = 3;
    private static final int CONNECT_TIMEOUT_MS = 30000;
    private static final int READ_TIMEOUT_MS = 180000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private PluginCall pendingCall;
    private volatile boolean downloading = false;

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject result = new JSObject();
        result.put("allowed", canRequestInstalls());
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        openInstallSettings();
        call.resolve();
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url", "").trim();
        if (url.isEmpty()) {
            call.reject("缺少 APK 地址");
            return;
        }

        if (!canRequestInstalls()) {
            JSObject result = new JSObject();
            result.put("ok", false);
            result.put("status", "need_permission");
            result.put("message", "请先允许安装未知应用");
            call.resolve(result);
            openInstallSettings();
            return;
        }

        if (downloading || pendingCall != null) {
            call.reject("已有更新任务在进行");
            return;
        }

        call.setKeepAlive(true);
        pendingCall = call;
        downloading = true;
        executor.execute(() -> downloadAndInstallSync(url));
    }

    private boolean canRequestInstalls() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void openInstallSettings() {
        Context context = getContext();
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
        intent.setData(Uri.parse("package:" + context.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }

    private void downloadAndInstallSync(String url) {
        File apk = null;
        Exception lastError = null;
        try {
            emitProgress("downloading", 0, -1);
            apk = prepareTargetFile();
            String[] candidates = buildDownloadCandidates(url);
            int attempt = 0;
            for (String candidate : candidates) {
                attempt += 1;
                try {
                    if (apk.exists()) {
                        // noinspection ResultOfMethodCallIgnored
                        apk.delete();
                    }
                    Log.i(TAG, "download attempt " + attempt + "/" + candidates.length + " url=" + candidate);
                    downloadToFile(candidate, apk);
                    if (!apk.exists() || apk.length() <= 0) {
                        throw new Exception("下载的安装包为空");
                    }
                    lastError = null;
                    break;
                } catch (Exception error) {
                    lastError = error;
                    Log.w(TAG, "download attempt " + attempt + " failed: " + error.getMessage());
                    if (attempt >= candidates.length) {
                        throw error;
                    }
                    try {
                        Thread.sleep(1200L * attempt);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        throw error;
                    }
                }
            }
            if (lastError != null) {
                throw lastError;
            }
            Log.i(TAG, "download success bytes=" + apk.length() + " path=" + apk.getAbsolutePath());
            installApk(apk);
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("status", "installing");
            result.put("message", "已打开安装界面");
            resolvePending(result);
        } catch (Exception error) {
            Log.e(TAG, "download/install failed", error);
            failPending(error.getMessage() != null ? error.getMessage() : "下载或安装失败");
        }
    }

    private String[] buildDownloadCandidates(String url) {
        if (url == null || url.isEmpty()) {
            return new String[0];
        }
        if (!url.contains("github.com") && !url.contains("githubusercontent.com")) {
            return new String[] { url };
        }
        return new String[] {
            url,
            "https://ghfast.top/" + url,
            "https://mirror.ghproxy.com/" + url,
        };
    }

    private File prepareTargetFile() throws Exception {
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) {
            throw new Exception("无法创建下载目录");
        }
        if (!dir.exists() && !dir.mkdirs()) {
            throw new Exception("无法创建下载目录");
        }
        File apk = new File(dir, APK_NAME);
        if (apk.exists() && !apk.delete()) {
            throw new Exception("无法清理旧安装包");
        }
        return apk;
    }

    private void downloadToFile(String startUrl, File target) throws Exception {
        String current = startUrl;
        HttpURLConnection connection = null;
        for (int redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
            URL url = new URL(current);
            connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setRequestProperty("User-Agent", "pt-phone-update");
            connection.setRequestProperty("Accept", "*/*");
            connection.connect();

            int code = connection.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String next = connection.getHeaderField("Location");
                connection.disconnect();
                if (next == null || next.isEmpty()) {
                    throw new Exception("下载跳转失败");
                }
                current = new URL(url, next).toString();
                continue;
            }

            if (code < 200 || code >= 300) {
                connection.disconnect();
                throw new Exception("下载失败（HTTP " + code + "）");
            }

            long total = connection.getContentLengthLong();
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(target)) {
                byte[] buffer = new byte[8192];
                long downloaded = 0;
                int read;
                long lastEmit = 0;
                while ((read = input.read(buffer)) != -1) {
                    output.write(buffer, 0, read);
                    downloaded += read;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 400) {
                        emitProgress("downloading", downloaded, total);
                        lastEmit = now;
                    }
                }
                output.flush();
            } finally {
                connection.disconnect();
            }
            emitProgress("downloading", target.length(), total > 0 ? total : target.length());
            return;
        }
        throw new Exception("下载跳转过多");
    }

    private void emitProgress(String phase, long bytes, long total) {
        JSObject progress = new JSObject();
        progress.put("phase", phase);
        progress.put("bytes", bytes);
        progress.put("total", total);
        mainHandler.post(() -> notifyListeners("progress", progress));
    }

    private void installApk(File apk) {
        Context context = getContext();
        Uri contentUri = FileProvider.getUriForFile(
            context,
            context.getPackageName() + ".fileprovider",
            apk
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }

    private void resolvePending(JSObject result) {
        downloading = false;
        mainHandler.post(() -> {
            if (pendingCall == null) {
                return;
            }
            pendingCall.resolve(result);
            pendingCall = null;
        });
    }

    private void failPending(String message) {
        downloading = false;
        mainHandler.post(() -> {
            if (pendingCall == null) {
                return;
            }
            JSObject result = new JSObject();
            result.put("ok", false);
            result.put("status", "error");
            result.put("message", message);
            pendingCall.resolve(result);
            pendingCall = null;
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (pendingCall != null) {
            pendingCall.reject("应用已关闭");
            pendingCall = null;
        }
        downloading = false;
        super.handleOnDestroy();
    }
}
