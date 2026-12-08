package com.moyejuluk.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // v2.3: plugin lokal pemutar WebView dalam aplikasi (NunoDrama).
        registerPlugin(InAppWebViewPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
