package com.mininoita.demo;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;

/** Production has no JavaScript capture/export interface. */
final class FlavorHooks {
    void attach(Activity activity, WebView game) {}
    void receive(int request, int result, Intent data) {}
    void close() {}
}
