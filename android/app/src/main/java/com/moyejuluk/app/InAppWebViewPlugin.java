package com.moyejuluk.app;

import android.content.Intent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * v2.3: buka pemutar NunoDrama di WebView dalam aplikasi
 * (NunoPlayerActivity) — bukan Chrome Custom Tab, bukan iframe.
 * Hanya membuka URL halaman pemutar resmi situs; aplikasi tidak
 * menyentuh segmen video / tidak mendekripsi apa pun.
 */
@CapacitorPlugin(name = "InAppWebView")
public class InAppWebViewPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        String dramaId = call.getString("id", "");
        int episode = call.getInt("episode", 1);
        int total = call.getInt("total", 0);
        String title = call.getString("title", "");
        String urlTemplate = call.getString("urlTemplate", "");
        if (url == null || url.isEmpty()) {
            call.reject("URL kosong");
            return;
        }
        Intent intent = new Intent(getContext(), NunoPlayerActivity.class);
        intent.putExtra(NunoPlayerActivity.EXTRA_URL, url);
        intent.putExtra(NunoPlayerActivity.EXTRA_ID, dramaId);
        intent.putExtra(NunoPlayerActivity.EXTRA_EPISODE, episode);
        intent.putExtra(NunoPlayerActivity.EXTRA_TOTAL, total);
        intent.putExtra(NunoPlayerActivity.EXTRA_TITLE, title);
        intent.putExtra(NunoPlayerActivity.EXTRA_URL_TEMPLATE, urlTemplate);
        getActivity().startActivity(intent);
        call.resolve();
    }
}
