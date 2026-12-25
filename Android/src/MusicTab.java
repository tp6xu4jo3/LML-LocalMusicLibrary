package local.lml.player;

import android.content.Intent;
import android.net.Uri;
import android.os.*;
import android.view.View;
import android.view.animation.PathInterpolator;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.lang.reflect.*;
import java.util.*;
import java.util.regex.*;
import org.json.*;

// The music sites. Each is a web view that slides in below LML's header and shows the site as it
// is: LML reads nothing from its pages and does not control them, and the site gets no access to
// the library. All that LML adds to a page is AWAY, which stops its players when LML is left or
// plays. They lie under LML's own page, which turns transparent, so LML's windows open over them;
// touches below the header go through to the site. One player is heard at a time, LML's own or a
// site's, whichever started last: a site takes the audio focus, and LML's player stops the sites.
final class MusicTab {

  // A web view plays on when its app is left. Until LML is back, its players are paused and may not
  // start: also those that a site keeps out of the page, and those of pages within the page.
  static final String AWAY =
    "(function(){if(window.__lmlAway)return;var away=false,known=[],play=HTMLMediaElement.prototype.play;" +
    "HTMLMediaElement.prototype.play=function(){" +
    "if(away)return Promise.reject(new DOMException('LML is in the background','NotAllowedError'));" +
    "var m=this;known=known.filter(function(r){return r.deref()&&r.deref()!==m}).concat(new WeakRef(m));" +
    "return play.apply(this,arguments)};" +
    "function set(on){away=on;if(on)known.map(function(r){return r.deref()})" +
    ".concat([].slice.call(document.querySelectorAll('video,audio'))).forEach(function(m){if(m)m.pause()});" +
    "for(var i=0;i<window.frames.length;i++)window.frames[i].postMessage(on?'lml:away':'lml:back','*')}" +
    "Object.defineProperty(window,'__lmlAway',{value:set});" +
    "if(window.top!==window)addEventListener('message',function(e){" +
    "if(e.source===window.parent&&(e.data==='lml:away'||e.data==='lml:back')){e.stopImmediatePropagation();set(e.data==='lml:away')}})})()";
  static final int WAIT_MS = 15000, SLIDE_MS = 340;

  final class Site {
    final String id, url;
    WebView view;
    // Until ready LML's page shows a spinner in its place.
    boolean ready, failed;
    int loads;

    Site(String id, String url) {
      this.id = id;
      this.url = url;
    }
  }

  static MusicTab live;

  final Home home;
  final FrameLayout container;
  final Handler handler = new Handler(Looper.getMainLooper());
  final Map<String, Site> sites = new LinkedHashMap<>();
  Site shown;
  boolean open, covered, front, asking;
  int questions;
  // Header height in pixels, as the page measured it.
  int top;
  // The short list of sites below the button: its touches stay with LML.
  final android.graphics.Rect hole = new android.graphics.Rect();

  MusicTab(Home home, FrameLayout container) {
    this.home = home;
    this.container = container;
    live = this;
  }

  // ---- Addresses.
  static String host(String url) {
    try {
      Uri u = Uri.parse(url);
      return "https".equals(u.getScheme()) && u.getHost() != null ? u.getHost().toLowerCase(Locale.ROOT) : "";
    } catch (Exception e) {
      return "";
    }
  }

  // "music.example.com" and "www.example.com" are both example.com's.
  static String domain(String host) {
    String[] p = host.split("[.]");
    int n = p.length;
    if (n < 3) return host;
    boolean two = p[n - 1].length() == 2 && p[n - 2].matches("com|co|net|org|gov|edu|ac|ne|or|idv");
    return two ? p[n - 3] + "." + p[n - 2] + "." + p[n - 1] : p[n - 2] + "." + p[n - 1];
  }

  // The site itself, and where people sign in to it.
  static boolean own(Site s, String host) {
    if (host == null) return false;
    host = host.toLowerCase(Locale.ROOT);
    if (domain(host).equals(domain(host(s.url)))) return true;
    if (host(s.url).equals("music.youtube.com") && host.matches("(.+[.])?(youtube|google)[.]com")) return true;
    return host.matches(
      "accounts[.]google[.][a-z.]+|accounts[.]youtube[.]com|(www|m)[.]facebook[.]com|appleid[.]apple[.]com|access[.]line[.]me"
    );
  }

  // ---- The tab.
  boolean takesTouch(float x, float y) {
    return open && shown != null && shown.ready && !covered && !asking && y >= top && !hole.contains((int) x, (int) y);
  }

  // A finger left LML's page and may have opened a window there. While a site loads the page can take
  // a moment to say so; until it has caught up the next touch is not given to the site.
  void touched() {
    if (!open) return;
    int ask = ++questions;
    asking = true;
    home.web.evaluateJavascript("0", v -> answered(ask));
    handler.postDelayed(() -> answered(ask), 2000);
  }

  void answered(int ask) {
    if (ask == questions) asking = false;
  }

  // An LML window is open over the site, or closed again.
  void cover(boolean on) {
    covered = on;
    if (on && open) home.web.requestFocus();
  }

  void hide() {
    if (!open) return;
    open = false;
    hole.setEmpty();
    container.postOnAnimation(() -> {
      if (open || home.isDestroyed()) return;
      home.web.requestFocus();
      home.js("musicShown(false)");
      if (shown != null) move(shown, 0, container.getWidth());
    });
  }

  void show(String id, String url, int height) throws IOException {
    if (id.isEmpty()) throw new IOException("找不到網站");
    if (host(url).isEmpty()) throw new IOException("網站網址需以 https:// 開頭");
    top = Math.max(0, height);
    Site old = open ? shown : null, s = sites.get(id);
    if (s == null || !s.url.equals(url)) {
      forget(id);
      sites.put(id, s = new Site(id, url));
    }
    Site now = s;
    boolean change = !open || s != shown;
    open = true;
    shown = s;
    if (s.view == null) create(s);
    else if (s.failed) load(s);
    for (Site each : sites.values()) place(each);
    if (!change) return;
    // Both halves start on the same frame, after the view was made.
    container.postOnAnimation(() -> {
      if (!open || shown != now || now.view == null || home.isDestroyed()) return;
      home.js("musicShown(true," + JSONObject.quote(now.id) + ")");
      home.js("musicReady(" + now.ready + ")");
      int wide = container.getWidth();
      if (old != null && old != now && old.view != null) move(old, 0, -wide);
      move(now, wide, 0);
    });
  }

  void move(Site s, float from, float to) {
    View v = s.view;
    if (v == null) return;
    v.animate().cancel();
    v.setTranslationX(from);
    v.setVisibility(View.VISIBLE);
    v.animate()
      .translationX(to)
      .setDuration(SLIDE_MS)
      .setInterpolator(new PathInterpolator(0.33f, 1, 0.68f, 1))
      // Hidden, not closed: the page stays as it was.
      .withEndAction(() -> {
        if (!open || s != shown) v.setVisibility(View.INVISIBLE);
      });
  }

  void place(Site s) {
    if (s.view == null) return;
    FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) s.view.getLayoutParams();
    if (p.topMargin == top) return;
    p.topMargin = top;
    s.view.setLayoutParams(p);
  }

  void back() {
    if (!open) return;
    if (shown != null && shown.view != null && shown.view.canGoBack()) shown.view.goBack();
    else hide();
  }

  // ---- Pages.
  void load(Site s) {
    ready(s, false);
    s.failed = false;
    int load = ++s.loads;
    s.view.loadUrl(s.url);
    // A page that never says it is done is shown as it stands.
    handler.postDelayed(() -> {
      if (s.view != null && load == s.loads && !s.ready) ready(s, true);
    }, WAIT_MS);
  }

  void ready(Site s, boolean on) {
    s.ready = on;
    if (s == shown) home.js("musicReady(" + on + ")");
  }

  static String desktop(String agent) {
    Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(agent);
    return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
      (m.find() ? m.group(1) : "120") + ".0.0.0 Safari/537.36";
  }

  void create(Site s) {
    WebView view = s.view = new WebView(home);
    view.setBackgroundColor(0xff030303);
    view.setVisibility(View.INVISIBLE);
    WebSettings set = view.getSettings();
    set.setJavaScriptEnabled(true);
    set.setDomStorageEnabled(true);
    set.setAllowFileAccess(false);
    set.setAllowContentAccess(false);
    set.setGeolocationEnabled(false);
    // StreetVoice signs in on its desktop page only, which fits itself to the phone.
    if (host(s.url).matches("(www[.])?streetvoice[.]com"))
      set.setUserAgentString(desktop(WebSettings.getDefaultUserAgent(home)));
    boolean early = early(view, AWAY);
    view.setWebChromeClient(
      new WebChromeClient() {
        // Only the playing of protected music; no camera, no microphone.
        public void onPermissionRequest(PermissionRequest r) {
          String music = PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID;
          if (Arrays.asList(r.getResources()).contains(music)) r.grant(new String[] { music });
          else r.deny();
        }
      }
    );
    view.setWebViewClient(
      new WebViewClient() {
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
          Uri link = r.getUrl();
          // No other apps, no plain http.
          if (!"https".equals(link.getScheme())) return true;
          if (!r.isForMainFrame() || !r.hasGesture() || r.isRedirect() || own(s, link.getHost())) return false;
          // Links to other sites open in the usual browser.
          try {
            home.startActivity(new Intent(Intent.ACTION_VIEW, link));
          } catch (Exception e) {
            home.message("無法開啟連結");
          }
          return true;
        }

        public void onPageStarted(WebView v, String page, android.graphics.Bitmap icon) {
          if (!early) v.evaluateJavascript(AWAY, null);
        }

        public void onPageFinished(WebView v, String page) {
          if (v != s.view) return;
          if (!front) away(s, true);
          if (!s.ready) ready(s, true);
        }

        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
          if (!r.isForMainFrame() || v != s.view) return;
          s.failed = true;
          ready(s, true);
          if (open && s == shown) home.message("無法開啟網站，請檢查網路連線");
        }

        // A killed renderer would otherwise take the whole app down with it.
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
          if (v == s.view) drop(s);
          return true;
        }
      }
    );
    container.addView(view, 0, new FrameLayout.LayoutParams(-1, -1));
    // LML's page lets the site show through; the container behind has the same colour.
    home.web.setBackgroundColor(0);
    place(s);
    load(s);
  }

  // Runs a script in the pages before their own scripts. The system's web view offers this only
  // through the interfaces that AndroidX's library uses, so they are called by name here. False when
  // this phone's web view does not have it.
  static boolean early(WebView view, String script) {
    String boundary = "org.chromium.support_lib_boundary.";
    try {
      ClassLoader chromium = WebView.getWebViewClassLoader();
      Method first = Class.forName("org.chromium.support_lib_glue.SupportLibReflectionUtil", false, chromium)
        .getDeclaredMethod("createWebViewProviderFactory");
      first.setAccessible(true);
      InvocationHandler factory = (InvocationHandler) first.invoke(null);
      Method create = Class.forName(boundary + "WebViewProviderFactoryBoundaryInterface", false, chromium)
        .getMethod("createWebView", WebView.class);
      InvocationHandler provider = (InvocationHandler) factory.invoke(null, create, new Object[] { view });
      Method add = Class.forName(boundary + "WebViewProviderBoundaryInterface", false, chromium)
        .getMethod("addDocumentStartJavaScript", String.class, String[].class);
      provider.invoke(null, add, new Object[] { script, new String[] { "*" } });
      return true;
    } catch (Throwable missing) {
      return false;
    }
  }

  void forget(String id) {
    Site s = sites.remove(id);
    if (s != null) drop(s);
  }

  void drop(Site s) {
    WebView old = s.view;
    s.view = null;
    s.loads++;
    if (s == shown) {
      ready(s, false);
      shown = null;
      if (open) {
        open = false;
        home.js("musicShown(false)");
      }
    }
    if (old == null) return;
    old.animate().cancel();
    container.removeView(old);
    old.destroy();
  }

  void destroy() {
    handler.removeCallbacksAndMessages(null);
    for (Site s : new ArrayList<>(sites.values())) drop(s);
    sites.clear();
    if (live == this) live = null;
  }

  // LML is in front, or left. The sites stop when it is left or the screen goes dark.
  void visible(boolean on) {
    front = on;
    for (Site s : sites.values()) {
      if (s.view == null) continue;
      if (on) s.view.onResume();
      away(s, !on);
      if (!on) s.view.onPause();
    }
  }

  void away(Site s, boolean on) {
    s.view.evaluateJavascript("window.__lmlAway&&__lmlAway(" + on + ")", null);
  }

  // LML's own player starts: the sites stop, and may start again when asked to.
  void quiet() {
    if (!front) return;
    for (Site s : sites.values()) {
      if (s.view == null) continue;
      away(s, true);
      away(s, false);
    }
  }

  // ---- The sites' icons, and what the page asks for by name.
  void icons(JSONArray hosts, boolean fetch) {
    File files = home.getFilesDir();
    List<String> names = new ArrayList<>();
    for (int i = 0; hosts != null && i < hosts.length() && i < 40; i++)
      if (SitePictures.host(hosts.optString(i))) names.add(hosts.optString(i));
    new Thread(() -> {
      for (String name : names) tellIcon(files, name);
      if (fetch) for (String name : names) if (SitePictures.fetchIcon(files, name)) tellIcon(files, name);
    }).start();
  }

  void tellIcon(File files, String name) {
    File f = SitePictures.icon(files, name);
    if (!f.exists()) return;
    String file = "Sites/" + name + ".png?" + f.lastModified();
    home.runOnUiThread(() -> home.js("siteIconKept(" + JSONObject.quote(name) + "," + JSONObject.quote(file) + ")"));
  }

  // True when the command was for the sites.
  boolean command(String key, JSONObject d) throws Exception {
    if (key.equals("siteForget")) forget(d.getString("id"));
    else if (key.equals("siteIcons")) icons(d.optJSONArray("hosts"), d.optBoolean("fetch"));
    else return false;
    return true;
  }
}
