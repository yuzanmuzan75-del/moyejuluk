package com.moyejuluk.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

/**
 * v2.5: Pemutar NunoDrama DI DALAM aplikasi — WebView layar penuh.
 *
 * Halaman pemutar resmi NunoDrama dibuka sebagai navigasi top-level
 * (bukan iframe — CSP frame-ancestors situs memblokir framing).
 * Aplikasi TIDAK menyentuh segmen video / TIDAK mendekripsi apa pun:
 * pemutar resmi situs yang memutar videonya sendiri.
 *
 * Slide ala TikTok: geser cepat atas/bawah di area video langsung
 * pindah episode berikut/sebelumnya (memuat URL watch episode itu
 * di WebView yang sama), tanpa ke menu episode dulu.
 *
 * v2.5: multi-platform — pola URL memakai {platform} (kode 2 digit,
 * mis. 05 ShortMax, 02 DramaBox, 06 Melolo) + {id} + {ep}.
 */
public class NunoPlayerActivity extends AppCompatActivity {
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_ID = "dramaId";
    public static final String EXTRA_EPISODE = "episode"; // 1-based
    public static final String EXTRA_TOTAL = "total";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_URL_TEMPLATE = "urlTemplate"; // mis. .../watch/{platform}/{id}?ep={ep}
    public static final String EXTRA_PLATFORM = "platform"; // kode 2 digit, mis. "05"

    private static final int SWIPE_MIN_DY = 120; // px
    private static final long SWIPE_MAX_MS = 600;

    private WebView webView;
    private WebChromeClient chromeClient;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private LinearLayout rootLayout;
    private TextView episodeLabel;
    private ProgressBar progressBar;

    private String platform = "05"; // v2.5: kode platform NunoDrama
    private String dramaId = "";
    private int episode = 1;
    private int total = 0;
    private String title = "";
    private String urlTemplate = ""; // kosong = tanpa pola episode (mis. DramaFren): slide nonaktif

    @SuppressLint({ "SetJavaScriptEnabled", "ClickableViewAccessibility" })
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent intent = getIntent();
        platform = intent.getStringExtra(EXTRA_PLATFORM);
        if (platform == null || platform.isEmpty()) platform = "05";
        dramaId = intent.getStringExtra(EXTRA_ID);
        if (dramaId == null) dramaId = "";
        episode = intent.getIntExtra(EXTRA_EPISODE, 1);
        if (episode < 1) episode = 1;
        total = intent.getIntExtra(EXTRA_TOTAL, 0);
        title = intent.getStringExtra(EXTRA_TITLE);
        if (title == null) title = "";
        urlTemplate = intent.getStringExtra(EXTRA_URL_TEMPLATE);
        if ((urlTemplate == null || urlTemplate.isEmpty()) && !dramaId.isEmpty()) {
            // Default: pola watch NunoDrama multi-platform.
            urlTemplate = "https://nunodrama.my.id/watch/{platform}/{id}?ep={ep}";
        }
        if (urlTemplate == null) urlTemplate = "";
        String url = intent.getStringExtra(EXTRA_URL);
        if (url == null || url.isEmpty()) {
            url = episodeUrl(episode);
        }

        // ---- Layout programatik: toolbar + progress + WebView ----
        rootLayout = new LinearLayout(this);
        rootLayout.setOrientation(LinearLayout.VERTICAL);
        rootLayout.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rootLayout.setBackgroundColor(Color.BLACK);

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setBackgroundColor(Color.parseColor("#141414"));
        toolbar.setPadding(8, 8, 8, 8);

        Button backBtn = new Button(this);
        backBtn.setText("‹ Kembali");
        backBtn.setTextColor(Color.WHITE);
        backBtn.setBackgroundColor(Color.TRANSPARENT);
        backBtn.setOnClickListener(v -> finish());
        toolbar.addView(backBtn);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(14);
        titleView.setSingleLine(true);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleLp.setMargins(8, 0, 8, 0);
        titleView.setLayoutParams(titleLp);
        toolbar.addView(titleView);

        Button prevBtn = new Button(this);
        prevBtn.setText("‹");
        prevBtn.setTextColor(Color.WHITE);
        prevBtn.setBackgroundColor(Color.TRANSPARENT);
        prevBtn.setOnClickListener(v -> goToEpisode(episode - 1));
        if (urlTemplate.isEmpty()) prevBtn.setVisibility(View.GONE);
        toolbar.addView(prevBtn);

        episodeLabel = new TextView(this);
        episodeLabel.setTextColor(Color.parseColor("#f6610f"));
        episodeLabel.setTextSize(13);
        episodeLabel.setPadding(4, 0, 4, 0);
        if (urlTemplate.isEmpty()) episodeLabel.setVisibility(View.GONE);
        toolbar.addView(episodeLabel);

        Button nextBtn = new Button(this);
        nextBtn.setText("›");
        nextBtn.setTextColor(Color.WHITE);
        nextBtn.setBackgroundColor(Color.TRANSPARENT);
        nextBtn.setOnClickListener(v -> goToEpisode(episode + 1));
        if (urlTemplate.isEmpty()) nextBtn.setVisibility(View.GONE);
        toolbar.addView(nextBtn);

        rootLayout.addView(toolbar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        rootLayout.addView(progressBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 6));

        webView = new WebView(this);
        rootLayout.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(rootLayout);
        updateEpisodeLabel();

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadsImagesAutomatically(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                progressBar.setVisibility(View.VISIBLE);
                syncEpisodeFromUrl(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.GONE);
                syncEpisodeFromUrl(url);
            }
        });

        chromeClient = new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setProgress(newProgress);
                if (newProgress >= 100) progressBar.setVisibility(View.GONE);
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                // Fullscreen video dari pemutar situs.
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                FrameLayout decor = (FrameLayout) getWindow().getDecorView();
                decor.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                rootLayout.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                if (fullscreenView == null) return;
                FrameLayout decor = (FrameLayout) getWindow().getDecorView();
                decor.removeView(fullscreenView);
                fullscreenView = null;
                if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
                fullscreenCallback = null;
                rootLayout.setVisibility(View.VISIBLE);
            }
        };
        webView.setWebChromeClient(chromeClient);

        // ---- Slide ala TikTok: geser cepat vertikal pindah episode ----
        webView.setOnTouchListener(new View.OnTouchListener() {
            float downX, downY;
            long downTime;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = e.getX();
                        downY = e.getY();
                        downTime = System.currentTimeMillis();
                        break;
                    case MotionEvent.ACTION_UP: {
                        float dx = e.getX() - downX;
                        float dy = e.getY() - downY;
                        long dt = System.currentTimeMillis() - downTime;
                        if (Math.abs(dy) > SWIPE_MIN_DY
                                && Math.abs(dy) > Math.abs(dx) * 1.5f
                                && dt < SWIPE_MAX_MS) {
                            if (dy < 0) goToEpisode(episode + 1); // geser atas = berikut
                            else goToEpisode(episode - 1); // geser bawah = sebelum
                            return true; // konsumsi: jangan jadi klik
                        }
                        break;
                    }
                    default:
                        break;
                }
                return false; // selain itu WebView tangani sendiri (scroll/klik)
            }
        });

        webView.loadUrl(url);
        if (urlTemplate.isEmpty()) {
            Toast.makeText(this, "Pilih serial di halaman ini, lalu tekan putar",
                    Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(this, "Geser ↑ episode berikut • ↓ episode sebelum",
                    Toast.LENGTH_SHORT).show();
        }
    }

    private void updateEpisodeLabel() {
        episodeLabel.setText(total > 0
                ? ("Ep " + episode + " / " + total)
                : ("Ep " + episode));
    }

    private void syncEpisodeFromUrl(String url) {
        if (url == null) return;
        try {
            Uri u = Uri.parse(url);
            String ep = u.getQueryParameter("ep");
            if (ep != null) {
                int n = Integer.parseInt(ep);
                if (n >= 1 && n != episode) {
                    episode = n;
                    updateEpisodeLabel();
                }
            }
        } catch (Exception ignored) {
            // URL bukan halaman watch Nuno — abaikan.
        }
    }

    private String episodeUrl(int ep) {
        return urlTemplate.replace("{platform}", platform).replace("{id}", dramaId).replace("{ep}", String.valueOf(ep));
    }

    private void goToEpisode(int ep) {
        if (urlTemplate.isEmpty()) return; // tanpa pola episode: navigasi lewat halaman situs
        if (dramaId.isEmpty()) return;
        if (ep < 1) {
            Toast.makeText(this, "Sudah episode pertama", Toast.LENGTH_SHORT).show();
            return;
        }
        if (total > 0 && ep > total) {
            Toast.makeText(this, "Sudah episode terakhir", Toast.LENGTH_SHORT).show();
            return;
        }
        episode = ep;
        updateEpisodeLabel();
        Toast.makeText(this, "Episode " + ep, Toast.LENGTH_SHORT).show();
        webView.loadUrl(episodeUrl(ep));
    }

    @Override
    public void onBackPressed() {
        if (fullscreenView != null && chromeClient != null) {
            chromeClient.onHideCustomView();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
