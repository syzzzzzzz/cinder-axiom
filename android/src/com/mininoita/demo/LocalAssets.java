package com.mininoita.demo;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;

final class LocalAssets extends WebViewClient {
    private final AssetManager assets;
    LocalAssets(AssetManager assets) { this.assets = assets; }

    private boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && "localhost".equals(uri.getEncodedAuthority());
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return !local(request.getUrl());
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = uri.getPath();
        if (!local(uri) || !"GET".equals(request.getMethod()) || path == null || !path.startsWith("/")
                || path.contains("..") || path.contains("\\") || path.contains("//") || path.indexOf(0) >= 0) {
            return error(403, "Forbidden");
        }
        String asset = path.equals("/") ? "index.html" : path.substring(1);
        try {
            return new WebResourceResponse(mime(asset), null, 200, "OK",
                Collections.singletonMap("X-Content-Type-Options", "nosniff"), assets.open("public/" + asset));
        } catch (IOException unavailable) {
            return error(404, "Not Found");
        }
    }

    private WebResourceResponse error(int code, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", code, reason,
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private String mime(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".ogg") || p.endsWith(".opus")) return "audio/ogg";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
