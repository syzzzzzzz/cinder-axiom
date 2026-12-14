package com.mininoita.demo;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.PixelCopy;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.atomic.AtomicBoolean;

/** Playtest-only, bundled local origin. No storage permission, paths or destinations from JavaScript. */
final class QaFileBridge {
    static final int EXPORT_REQUEST = 1211;
    private static final long MAX_BYTES = 72L * 1024 * 1024;
    private final Activity activity;
    private final WebView view;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicBoolean capturing = new AtomicBoolean();
    private File file;
    private FileOutputStream output;
    private long length;
    private boolean choosing;
    private volatile boolean closed;

    QaFileBridge(Activity activity, WebView view) {
        this.activity = activity;
        this.view = view;
    }

    @JavascriptInterface public void capture() {
        if (closed || !capturing.compareAndSet(false, true)) return;
        main.post(new Runnable() { @Override public void run() { requestFrame(); } });
    }

    private void requestFrame() {
        int w = view.getWidth(), h = view.getHeight();
        if (closed || w < 1 || h < 1) { frame(""); return; }
        double scale = Math.min(1.0, 1600.0 / Math.max(w, h));
        final Bitmap bitmap = Bitmap.createBitmap(Math.max(1, (int)(w * scale)),
            Math.max(1, (int)(h * scale)), Bitmap.Config.ARGB_8888);
        try {
            PixelCopy.request(activity.getWindow(), bitmap, new PixelCopy.OnPixelCopyFinishedListener() {
                @Override public void onPixelCopyFinished(int result) {
                    if (result != PixelCopy.SUCCESS) { bitmap.recycle(); frame(""); return; }
                    new Thread(new Runnable() {
                        @Override public void run() { encodeFrame(bitmap); }
                    }, "cinder-qa-capture").start();
                }
            }, main);
        } catch (RuntimeException error) { bitmap.recycle(); frame(""); }
    }

    private void encodeFrame(Bitmap bitmap) {
        try {
            ByteArrayOutputStream encoded = new ByteArrayOutputStream();
            boolean ok = bitmap.compress(Bitmap.CompressFormat.JPEG, 82, encoded);
            frame(ok ? Base64.encodeToString(encoded.toByteArray(), Base64.NO_WRAP) : "");
        } catch (RuntimeException error) { frame(""); }
        finally { bitmap.recycle(); }
    }

    private void frame(final String base64) {
        capturing.set(false);
        main.post(new Runnable() {
            @Override public void run() {
                if (!closed) view.evaluateJavascript(
                    "dispatchEvent(new CustomEvent('cinder:qa-frame',{detail:" + JSONObject.quote(base64) + "}))",
                    null);
            }
        });
    }

    @JavascriptInterface public synchronized boolean begin() {
        if (closed || choosing || output != null) return false;
        try {
            file = File.createTempFile("cinder-qa-", ".zip", activity.getCacheDir());
            output = new FileOutputStream(file);
            length = 0;
            return true;
        } catch (IOException err) { cleanup(); return false; }
    }

    @JavascriptInterface public synchronized boolean append(String encoded) {
        if (output == null || closed || encoded == null || encoded.length() > 65536) return false;
        try {
            byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
            if (length + bytes.length > MAX_BYTES) return false;
            output.write(bytes);
            length += bytes.length;
            return true;
        } catch (IllegalArgumentException | IOException err) { return false; }
    }

    @JavascriptInterface public synchronized boolean finish() {
        if (output == null || length == 0 || closed) return false;
        try { output.close(); } catch (IOException error) { cleanup(); return false; }
        output = null;
        choosing = true;
        main.post(new Runnable() {
            @Override public void run() {
                if (closed) return;
                Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/zip").putExtra(Intent.EXTRA_TITLE, "cinder-axiom-qa.zip");
                try { activity.startActivityForResult(picker, EXPORT_REQUEST); }
                catch (RuntimeException err) { cleanup(); toast("无法打开系统文件选择器"); }
            }
        });
        return true;
    }

    @JavascriptInterface public synchronized void abort() {
        if (!choosing) cleanup();
    }

    void receive(int result, Intent data) {
        if (result != Activity.RESULT_OK || data == null || data.getData() == null) { cleanup(); return; }
        final Uri uri = data.getData();
        new Thread(new Runnable() {
            @Override public void run() { writeUri(uri); }
        }, "cinder-qa-export").start();
    }

    private void writeUri(Uri uri) {
        boolean ok = false;
        try (FileInputStream input = new FileInputStream(file);
                OutputStream destination = activity.getContentResolver().openOutputStream(uri, "wt")) {
            if (destination == null) throw new IOException("No output stream");
            byte[] buffer = new byte[32768];
            for (int n; (n = input.read(buffer)) != -1; ) destination.write(buffer, 0, n);
            destination.flush();
            ok = true;
        } catch (IOException | RuntimeException error) { /* No record is deleted on an export failure. */ }
        finally { cleanup(); }
        toast(ok ? "试玩记录 ZIP 已导出" : "导出失败，记录仍保存在本机");
    }

    private void toast(final String text) {
        main.post(new Runnable() {
            @Override public void run() {
                if (!closed) Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
            }
        });
    }

    synchronized void close() { closed = true; cleanup(); }

    private synchronized void cleanup() {
        if (output != null) {
            try { output.close(); } catch (IOException ignored) { }
        }
        output = null;
        if (file != null) file.delete();
        file = null;
        choosing = false;
        length = 0;
    }
}
