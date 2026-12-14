package com.mininoita.demo;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.os.SystemClock;
import android.widget.Toast;
import android.webkit.WebSettings;
import android.webkit.WebView;

public final class MainActivity extends Activity {
    private WebView game;
    private QaFileBridge qa;
    private long exitDeadline;
    private static final String HOME = "https://localhost/index.html?touch=1&native=android";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        immersive();
        WebView.setWebContentsDebuggingEnabled(false);
        game = new WebView(this);
        WebSettings options = game.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setAllowContentAccess(false);
        options.setAllowFileAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setMediaPlaybackRequiresUserGesture(true);
        game.setWebViewClient(new LocalAssets(getAssets()));
        if (BuildSettings.QA) {
            qa = new QaFileBridge(this, game);
            game.addJavascriptInterface(qa, "CinderQa");
        }
        setContentView(game);
        game.loadUrl(HOME);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immersive();
    }

    @Override public void onBackPressed() {
        String route = "(function(){const dialogs=document.querySelectorAll('dialog[open]');"
            + "const focused=document.activeElement?.closest('dialog[open]');"
            + "const d=focused||dialogs[dialogs.length-1];"
            + "if(d){if(d.dispatchEvent(new Event('cancel',{cancelable:true}))&&d.open)d.close();"
            + "return 'handled';}"
            + "if(!dispatchEvent(new Event('mininoita:native-back',{cancelable:true})))return 'handled';"
            + "if(document.body?.dataset.mode==='MENU'&&document.getElementById('modeHub')?.hidden===false"
            + "&&document.getElementById('hubPauseLayer')?.hidden===true)return 'menu';"
            + "for(const t of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(t,"
            + "{code:'Escape',key:'Escape',bubbles:true,cancelable:true}));return 'handled';})()";
        game.evaluateJavascript(route, new android.webkit.ValueCallback<String>() {
            @Override public void onReceiveValue(String result) { handleBackRoute(result); }
        });
    }

    private void handleBackRoute(String result) {
            if (!"\"menu\"".equals(result)) { exitDeadline = 0; return; }
            long now = SystemClock.elapsedRealtime();
            if (now < exitDeadline) { finish(); return; }
            exitDeadline = now + 2000;
            Toast.makeText(this, "再按一次返回键退出熔序", Toast.LENGTH_SHORT).show();
    }

    @Override protected void onPause() {
        exitDeadline = 0;
        if (game != null) {
            game.evaluateJavascript("dispatchEvent(new Event('mininoita:native-pause'))", null);
            game.onPause();
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (game != null) {
            game.onResume();
            game.evaluateJavascript("dispatchEvent(new Event('mininoita:native-resume'))", null);
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == QaFileBridge.EXPORT_REQUEST && qa != null) qa.receive(result, data);
    }

    @Override protected void onDestroy() {
        if (qa != null) qa.close();
        if (game != null) {
            ((android.view.ViewGroup) game.getParent()).removeView(game);
            game.destroy();
        }
        super.onDestroy();
    }
}
