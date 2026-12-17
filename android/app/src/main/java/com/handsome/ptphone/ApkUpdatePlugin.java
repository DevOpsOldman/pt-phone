package com.handsome.ptphone;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "ApkUpdate")
public class ApkUpdatePlugin extends Plugin {
    private static final String APK_NAME = "pt-phone-update.apk";

    private long downloadId = -1L;
    private PluginCall pendingCall;
    private BroadcastReceiver downloadReceiver;

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject result = new JSObject();
        result.put("allowed", canRequestInstalls());
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
        intent.setData(Uri.parse("package:" + context.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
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

        if (pendingCall != null) {
            call.reject("已有更新任务在进行");
            return;
        }

        call.setKeepAlive(true);
        pendingCall = call;
        startDownload(url);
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

    private void startDownload(String url) {
        Context context = getContext();
        File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) {
            failPending("无法创建下载目录");
            return;
        }
        if (!dir.exists() && !dir.mkdirs()) {
            failPending("无法创建下载目录");
            return;
        }

        File apk = new File(dir, APK_NAME);
        if (apk.exists() && !apk.delete()) {
            failPending("无法清理旧安装包");
            return;
        }

        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        request.setTitle("PT下载 更新");
        request.setDescription("正在下载新版本");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, APK_NAME);
        request.addRequestHeader("User-Agent", "pt-phone-update");
        request.setAllowedOverMetered(true);
        request.setAllowedOverRoaming(true);

        DownloadManager manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            failPending("系统下载服务不可用");
            return;
        }

        registerDownloadReceiver();
        downloadId = manager.enqueue(request);

        JSObject progress = new JSObject();
        progress.put("phase", "downloading");
        notifyListeners("progress", progress);
    }

    private void registerDownloadReceiver() {
        unregisterDownloadReceiver();
        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (id != downloadId) {
                    return;
                }
                handleDownloadFinished(id);
            }
        };

        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(downloadReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            context.registerReceiver(downloadReceiver, filter);
        }
    }

    private void unregisterDownloadReceiver() {
        if (downloadReceiver == null) {
            return;
        }
        try {
            getContext().unregisterReceiver(downloadReceiver);
        } catch (IllegalArgumentException ignored) {
            // already unregistered
        }
        downloadReceiver = null;
    }

    private void handleDownloadFinished(long id) {
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            failPending("系统下载服务不可用");
            return;
        }

        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(id);
        try (Cursor cursor = manager.query(query)) {
            if (cursor == null || !cursor.moveToFirst()) {
                failPending("下载结果无效");
                return;
            }

            int statusIndex = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            int reasonIndex = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);
            int localUriIndex = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
            int status = statusIndex >= 0 ? cursor.getInt(statusIndex) : DownloadManager.STATUS_FAILED;

            if (status != DownloadManager.STATUS_SUCCESSFUL) {
                int reason = reasonIndex >= 0 ? cursor.getInt(reasonIndex) : -1;
                failPending("下载失败（" + reason + "）");
                return;
            }

            String localUri = localUriIndex >= 0 ? cursor.getString(localUriIndex) : null;
            File apk = resolveApkFile(localUri);
            if (apk == null || !apk.exists()) {
                failPending("找不到已下载的安装包");
                return;
            }

            try {
                installApk(apk);
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("status", "installing");
                result.put("message", "已打开安装界面");
                resolvePending(result);
            } catch (Exception error) {
                failPending(error.getMessage() != null ? error.getMessage() : "无法打开安装界面");
            }
        } finally {
            unregisterDownloadReceiver();
            downloadId = -1L;
        }
    }

    private File resolveApkFile(String localUri) {
        File fallback = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), APK_NAME);
        if (localUri == null || localUri.isEmpty()) {
            return fallback.exists() ? fallback : null;
        }
        try {
            Uri uri = Uri.parse(localUri);
            if ("file".equalsIgnoreCase(uri.getScheme()) && uri.getPath() != null) {
                return new File(uri.getPath());
            }
        } catch (Exception ignored) {
            // fall through
        }
        return fallback.exists() ? fallback : null;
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
        if (pendingCall == null) {
            return;
        }
        pendingCall.resolve(result);
        pendingCall = null;
    }

    private void failPending(String message) {
        unregisterDownloadReceiver();
        downloadId = -1L;
        if (pendingCall == null) {
            return;
        }
        JSObject result = new JSObject();
        result.put("ok", false);
        result.put("status", "error");
        result.put("message", message);
        pendingCall.resolve(result);
        pendingCall = null;
    }

    @Override
    protected void handleOnDestroy() {
        unregisterDownloadReceiver();
        if (pendingCall != null) {
            pendingCall.reject("应用已关闭");
            pendingCall = null;
        }
        super.handleOnDestroy();
    }
}
