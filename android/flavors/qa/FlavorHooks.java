package com.mininoita.demo;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;

final class FlavorHooks {
    private QaFileBridge qa;

    void attach(Activity activity, WebView game) {
        qa = new QaFileBridge(activity, game);
        game.addJavascriptInterface(qa, "CinderQa");
    }

    void receive(int request, int result, Intent data) {
        if (request == QaFileBridge.EXPORT_REQUEST && qa != null) qa.receive(result, data);
    }

    void close() {
        if (qa != null) qa.close();
    }
}
