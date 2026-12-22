package local.lml.player;

import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.view.animation.PathInterpolator;
import android.webkit.*;
import android.widget.FrameLayout;

// The YouTube Music tab: a second web view that slides in below LML's header. It is a plain web page
// to LML. It gets no bridge and no access to the library. It lies under LML's own page, which turns
// transparent, so LML's windows open over it. Touches below the header go through to it.
final class MusicTab {

  static final String HOME = "https://music.youtube.com/";
  static final String SOUNDING =
    "[].some.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.ended&&!m.muted})";
  static final String PAUSE = "document.querySelectorAll('video,audio').forEach(function(m){m.pause()})";

  // The site draws its page by script long after it has loaded, so words on the page mean it is there.
  static final String DRAWN =
    "location.protocol=='https:'&&!!document.body&&document.body.innerText.trim().length>80";
  static final int DRAWN_MS = 150, DRAWN_TRIES = 100;

  final Home home;
  final FrameLayout container;
  WebView view;
  boolean open, covered, failed, sounding, ready;
  // Header height in pixels, as the page measured it.
  int top, ticks, loads;

  MusicTab(Home home, FrameLayout container) {
    this.home = home;
    this.container = container;
  }

  boolean takesTouch(float y) {
    return open && ready && !covered && y >= top;
  }

  // An LML window is open over the site, or closed again.
  void cover(boolean on) {
    covered = on;
    if (on && open) home.web.requestFocus();
  }

  void show(boolean on, int height) {
    top = Math.max(0, height);
    boolean change = on != open;
    open = on;
    if (on && view == null) create();
    if (view == null) return;
    FrameLayout.LayoutParams place = (FrameLayout.LayoutParams) view.getLayoutParams();
    if (place.topMargin != top) {
      place.topMargin = top;
      view.setLayoutParams(place);
    }
    if (!change) return;
    if (on && failed) load();
    // Both halves start on the same frame, after the view was made.
    container.postOnAnimation(this::slide);
  }

  void slide() {
    WebView v = view;
    if (v == null || home.isDestroyed()) return;
    boolean on = open;
    if (on && v.getVisibility() != View.VISIBLE) {
      v.setTranslationX(container.getWidth());
      v.setVisibility(View.VISIBLE);
    }
    home.js("musicShown(" + on + ")");
    v.animate()
      .translationX(on ? 0 : container.getWidth())
      .setDuration(340)
      .setInterpolator(new PathInterpolator(0.33f, 1, 0.68f, 1))
      // Hidden, not closed: the page stays as it was.
      .withEndAction(() -> {
        if (!open) v.setVisibility(View.INVISIBLE);
      });
  }

  // LML's page shows a spinner over the site until it is drawn.
  void load() {
    ready(false);
    view.loadUrl(HOME);
    check(view, ++loads, 0);
  }

  void check(WebView v, int load, int tries) {
    v.postDelayed(() -> {
      if (v != view || load != loads || ready) return;
      v.evaluateJavascript(DRAWN, value -> {
        if (v != view || load != loads || ready) return;
        if ("true".equals(value) || tries >= DRAWN_TRIES) ready(true);
        else check(v, load, tries + 1);
      });
    }, DRAWN_MS);
  }

  void ready(boolean on) {
    ready = on;
    home.js("musicReady(" + on + ")");
  }

  void back() {
    if (!open) return;
    if (view != null && view.canGoBack()) view.goBack();
    else show(false, top);
  }

  void create() {
    WebView made = view = new WebView(home);
    made.setBackgroundColor(0xff030303);
    made.setVisibility(View.INVISIBLE);
    WebSettings s = made.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    made.setWebViewClient(
      new WebViewClient() {
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
          Uri link = r.getUrl();
          // No other apps, no plain http.
          if (!"https".equals(link.getScheme())) return true;
          if (!r.isForMainFrame() || !r.hasGesture() || r.isRedirect() || own(link.getHost())) return false;
          // Links to other sites open in the usual browser.
          try {
            home.startActivity(new Intent(Intent.ACTION_VIEW, link));
          } catch (Exception e) {
            home.message("無法開啟連結");
          }
          return true;
        }

        public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
          failed = false;
        }

        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
          if (!r.isForMainFrame()) return;
          failed = true;
          ready(true);
          if (open) home.message("無法開啟 YouTube Music，請檢查網路連線");
        }

        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
          if (v == view) drop();
          return true;
        }
      }
    );
    container.addView(made, 0, new FrameLayout.LayoutParams(-1, -1));
    // LML's page lets the site show through; the container behind has the same colour.
    home.web.setBackgroundColor(0);
    load();
  }

  static boolean own(String host) {
    return host != null && host.matches("(.+[.])?(youtube|google)[.]com|accounts[.]google[.][a-z.]+");
  }

  void drop() {
    WebView old = view;
    view = null;
    sounding = false;
    ready(false);
    if (open) {
      open = false;
      home.js("musicShown(false)");
    }
    if (old == null) return;
    container.removeView(old);
    old.destroy();
  }

  void visible(boolean on) {
    if (view == null) return;
    if (on) view.onResume();
    else view.onPause();
  }

  // Only one of the two players is heard at a time: the one that started last. Called on every tick.
  void watch() {
    WebView v = view;
    if (v == null || ++ticks % 3 != 0) return;
    v.evaluateJavascript(SOUNDING, value -> {
      if (v != view) return;
      boolean now = "true".equals(value), started = now && !sounding;
      sounding = now;
      Playback player = Playback.instance;
      if (!now || player == null || !player.playing) return;
      if (started) player.pause();
      else {
        sounding = false;
        v.evaluateJavascript(PAUSE, null);
      }
    });
  }
}
