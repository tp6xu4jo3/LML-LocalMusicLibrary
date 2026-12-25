package local.lml.player;

import android.app.Activity;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public class Home extends Activity {

  static volatile Library library;
  static final ExecutorService io = Executors.newSingleThreadExecutor();
  final Handler handler = new Handler(Looper.getMainLooper());
  SharedPreferences prefs;
  WebView web;
  MusicTab music;
  ValueCallback<Uri[]> picker;
  String pendingLyricsExport;

  void focus(boolean on) {
    WindowInsetsController ctl = getWindow().getInsetsController();
    if (ctl == null) return;
    ctl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    if (on) ctl.hide(WindowInsets.Type.systemBars());
    else ctl.show(WindowInsets.Type.systemBars());
  }

  void download(JSONObject request, List<Uri> files) {
    if (saving) return;
    if (Playback.instance != null) Playback.instance.remember();
    Library target = library;
    saving = true;
    generation++;
    io.execute(() -> {
      Downloader.reset();
      boolean youtube = request.has("link"), picked = request.optBoolean("picked");
      Downloader downloader = youtube ? new Downloader(this, target, request) : null;
      String result = "已加入音樂庫";
      boolean fine = false;
      try {
        if (youtube) {
          downloader.run();
          result = "下載完成，共 " + downloader.count + " 首";
          fine = true;
        } else {
          if (request.optBoolean("demo")) runOnUiThread(() -> js("demoProgress(0)"));
          Imports imports = new Imports(this, target);
          if (picked) result = imports.runFiles(files, request);
          else imports.run(request, files);
          if (!picked || imports.imported + imports.duplicates > 0) target.save();
          fine = imports.failed.isEmpty() && !imports.cancelled;
        }
      } catch (Downloader.Cancelled stop) {
        result = "已取消，已完成 " + (youtube ? downloader.count : 0) + " 首";
      } catch (Exception failure) {
        result = (youtube ? "下載失敗 · " + downloader.stage + " · " : "匯入未完成 · ") +
          (failure.getMessage() == null ? failure.getClass().getSimpleName() : failure.getMessage());
      }
      Downloader.reset();
      String note = result;
      boolean ok = fine;
      runOnUiThread(() -> {
        saving = false;
        displayed = false;
        if (!isDestroyed()) {
          // Downloads and imports from the import window report in that window.
          if (youtube || picked) js("downloadProgress(" + JSONObject.quote(note) + ",true," + ok + ")");
          else if (request.optBoolean("demo")) {
            if (note.startsWith("已加入")) js("demoProgress(100)");
            else js("demoProgress(-1," + JSONObject.quote(note) + ")");
          } else message(note);
          reload();
        }
      });
    });
  }

  void demo() {
    try {
      download(new JSONObject().put("demo", true), null);
    } catch (Exception ignored) {}
  }

  boolean loaded, active, saving, wants, displayed, screenOn;
  // Files picked in the import window, kept until "開始匯入".
  List<Uri> pickedFiles;
  int generation, ticks, checkTicks;
  boolean checking;
  volatile Spectrum spectrum;

  static final String BASE = "https://lml.invalid/";
  final BroadcastReceiver receiver = new BroadcastReceiver() {
    public void onReceive(Context c, Intent i) {
      String a = i.getAction();
      if (Intent.ACTION_POWER_DISCONNECTED.equals(a)) {
        if (active) reload();
        return;
      }
      screenOn = !Intent.ACTION_SCREEN_OFF.equals(a);
      visibility();
    }
  };

  public void onCreate(Bundle state) {
    super.onCreate(state);
    prefs = getSharedPreferences("local", 0);
    web = new WebView(this) {
      // In a music site's tab, touches outside LML's own parts fall to the site below.
      public boolean onTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN && music.takesTouch(e.getX(), e.getY())) return false;
        boolean taken = super.onTouchEvent(e);
        if (e.getActionMasked() == MotionEvent.ACTION_UP) music.touched();
        return taken;
      }
    };
    web.setBackgroundColor(0xff0a0b0e);
    android.widget.FrameLayout container = new android.widget.FrameLayout(this);
    container.setBackgroundColor(0xff0a0b0e);
    container.setOnApplyWindowInsetsListener((v, i) -> {
      Insets e = i.getInsets(
        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
      );
      v.setPadding(e.left, e.top, e.right, e.bottom);
      return WindowInsets.CONSUMED;
    });
    container.addView(web);
    music = new MusicTab(this, container);
    setContentView(container);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setBlockNetworkLoads(true);
    web.setWebChromeClient(
      new WebChromeClient() {
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
          if (picker != null) picker.onReceiveValue(null);
          picker = callback;
          startActivityForResult(params.createIntent(), 2);
          return true;
        }
      }
    );
    web.addJavascriptInterface(new Bridge(), "LML");
    web.setWebViewClient(
      new WebViewClient() {
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
          return true;
        }

        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
          Uri u = r.getUrl();
          String path = u.getPath();
          try {
            if (
              u.toString().startsWith(BASE) &&
              path.matches(
                "/(mark[.]png|index[.]html|desktop[.]css|mobile[.]css|variants[.]js|shared[.]js|download[.]js|lyrics[.]js|motion[.]js|mobile[.]js|history[.]js|licenses[.]js|sites[.]js|settings[.]js|tour[.]js|backups[.]js)"
              )
            ) return new WebResourceResponse(
              path.endsWith("png")
                ? "image/png"
                : path.endsWith("js")
                  ? "application/javascript"
                  : path.endsWith("css") ? "text/css" : "text/html",
              "UTF-8",
              getAssets().open(path.substring(1))
            );
            // The music sites' icons: the page may not fetch them itself.
            if (u.toString().startsWith(BASE + "Sites/") && path.endsWith(".png")) {
              String host = path.substring(7, path.length() - 4);
              if (SitePictures.host(host)) return new WebResourceResponse(
                "image/png",
                null,
                new FileInputStream(SitePictures.icon(getFilesDir(), host))
              );
            }
            Library lib = library;
            if (lib != null && u.toString().startsWith(BASE) && path.matches("/Covers/[0-9a-f]{64}[.]jpg")) {
              Uri image = lib.docs.get(path.substring(1));
              if (image != null) return new WebResourceResponse(
                "image/jpeg",
                null,
                getContentResolver().openInputStream(image)
              );
            }
          } catch (Exception ignored) {}
          return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
        }

        public void onPageFinished(WebView v, String url) {
          loaded = true;
          displayed = false;
          visibility();
          reload();
        }

        // A killed renderer would otherwise take the whole app, playback included, down with it.
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
          if (v == web && !isDestroyed()) recreate();
          return true;
        }
      }
    );
    web.loadUrl(BASE + "index.html");
    IntentFilter f = new IntentFilter(Intent.ACTION_POWER_DISCONNECTED);
    f.addAction(Intent.ACTION_SCREEN_OFF);
    f.addAction(Intent.ACTION_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, f, RECEIVER_NOT_EXPORTED);
    else registerReceiver(receiver, f);
  }

  void js(String code) {
    if (loaded && !isDestroyed()) web.evaluateJavascript(code, null);
  }

  void message(String s) {
    Toast.makeText(this, s, Toast.LENGTH_LONG).show();
  }

  void intro(String s) {
    displayed = false;
    js("intro(" + JSONObject.quote(s) + ")");
  }

  public void onResume() {
    super.onResume();
    active = true;
    screenOn = getSystemService(PowerManager.class).isInteractive();
    visibility();
    if (loaded) reload();
  }

  public void onPause() {
    active = false;
    visibility();
    super.onPause();
  }

  public void onDestroy() {
    generation++;
    unregisterReceiver(receiver);
    stopSpectrum();
    handler.removeCallbacks(tick);
    loaded = false;
    music.destroy();
    web.destroy();
    super.onDestroy();
  }

  public void onBackPressed() {
    if (!loaded) {
      moveTaskToBack(true);
      return;
    }
    web.evaluateJavascript("back()", v -> {
      if (!"true".equals(v)) moveTaskToBack(true);
    });
  }

  void visibility() {
    handler.removeCallbacks(tick);
    if (active && screenOn) {
      web.onResume();
      music.visible(true);
      js("focusMotion(true)");
      if (loaded) handler.post(tick);
    } else {
      stopSpectrum();
      js("focusMotion(false)");
      web.onPause();
      music.visible(false);
    }
  }

  void stopSpectrum() {
    Spectrum old = spectrum;
    spectrum = null;
    if (old != null) old.close();
  }

  void analyze(Playback p) {
    if (!active || !screenOn || !wants || p == null || !p.playing || !p.ready) {
      stopSpectrum();
      return;
    }
    Uri uri = p.lib.song(p.id());
    if (uri == null) {
      stopSpectrum();
      return;
    }
    if (
      spectrum != null && (!uri.equals(spectrum.uri) || Math.abs(spectrum.position() - p.position()) > 180)
    ) stopSpectrum();
    if (spectrum == null) spectrum = new Spectrum(this, uri, p.position());
    else spectrum.sync(p.position());
  }

  final Runnable tick = new Runnable() {
    public void run() {
      if (!active || !screenOn || !loaded) return;
      Playback p = Playback.instance;
      analyze(p);
      if (displayed) {
        String id = p == null ? prefs.getString("song", "") : p.id();
        js(
          "statusUpdate(" +
          JSONObject.quote(id) +
          "," +
          (p != null && p.playing) +
          "," +
          (p == null ? prefs.getInt("offset", 0) : p.position()) +
          "," +
          (p == null ? 0 : p.duration()) +
          "," +
          (p != null && p.shuffle) +
          "," +
          (p == null ? 0 : p.repeat) +
          ")"
        );
      }
      if (p != null && p.playing && ++ticks % 50 == 0) p.remember();
      if (++checkTicks % 20 == 0 && library != null && !saving && !checking) {
        checking = true;
        Library snapshot = library;
        io.execute(() -> {
          boolean changed = false;
          try {
            changed = snapshot.hasNewIndex();
          } catch (Exception ignored) {}
          final boolean refresh = changed;
          runOnUiThread(() -> {
            checking = false;
            if (refresh && active && snapshot == library && !isDestroyed()) reload();
          });
        });
      }
      handler.postDelayed(this, 200);
    }
  };

  boolean musicTree(Uri u) {
    if (u == null || !android.provider.DocumentsContract.isTreeUri(u)) return false;
    String id = android.provider.DocumentsContract.getTreeDocumentId(u);
    return id.endsWith(":Music") || id.endsWith(":Music/LML");
  }

  void reload() {
    if (saving || !loaded) return;
    String path = prefs.getString("tree", null);
    if (path == null) {
      for (UriPermission grant : getContentResolver().getPersistedUriPermissions()) {
        if (grant.isReadPermission() && grant.isWritePermission() && musicTree(grant.getUri())) {
          prefs.edit().putString("tree", grant.getUri().toString()).apply();
          reload();
          return;
        }
      }
      intro("請授權內部儲存空間的 Music，將自動沿用或建立 LML 曲庫。也可直接選擇 Music/LML。");
      return;
    }
    int token = ++generation;
    io.execute(() -> {
      try {
        Library next = new Library(getApplicationContext(), Uri.parse(path));
        runOnUiThread(() -> {
          if (isDestroyed() || generation != token || saving) return;
          boolean same =
            library != null &&
            Objects.equals(library.base, next.base) &&
            Objects.equals(library.edit, next.edit);
          if (next.lost) {
            library = next;
            displayed = false;
            try {
              js("libraryBroken(" + new Backup(next).list() + ")");
            } catch (Exception e) {
              intro("讀取失敗。" + e.getMessage());
            }
            return;
          }
          if (!same || !displayed) {
            library = next;
            Playback service = Playback.instance;
            if (service != null && service.id() != null) {
              if (next.view.tracks.containsKey(service.id())) {
                String current = service.id();
                service.order.retain(next.view.tracks.keySet());
                service.index = service.queue.indexOf(current);
                service.lib = next;
                service.update();
              } else stopService(new Intent(this, Playback.class));
            }
            render();
            if (
              next.view.tracks.isEmpty() &&
              next.base == null &&
              next.edit == null &&
              !prefs.getBoolean("demo", false)
            ) {
              prefs.edit().putBoolean("demo", true).apply();
              demo();
            }
          }
        });
      } catch (Exception e) {
        runOnUiThread(() -> {
          if (token == generation) intro("讀取失敗。" + e.getMessage());
        });
      }
    });
  }

  void render() {
    displayed = true;
    int latest = library.latestUpdate();
    JSONArray gone = new JSONArray();
    for (String id : library.view.tracks.keySet()) if (library.song(id) == null) gone.put(id);
    js("receive(" + library.db.toString() + "," + library.installed + "," + latest + "," + JSONObject.quote(library.versionName) + "," + gone + ")");
    fillQuality();
    handler.removeCallbacks(daily);
    handler.postDelayed(daily, 4000);
  }

  // Songs from before 2.1.3 get their quality measured in the background; the results are
  // saved in one short change, then the page shows the badges.
  boolean filling;

  void fillQuality() {
    Library lib = library;
    if (lib == null || filling || saving) return;
    filling = true;
    io.execute(() -> {
      Map<String, String> found = new HashMap<>();
      try {
        JSONArray songs = lib.db.getJSONArray("tracks");
        JSONObject files = lib.root.getJSONObject("files");
        for (int i = 0; i < songs.length(); i++) {
          JSONObject t = songs.getJSONObject(i);
          if (t.has("quality")) continue;
          String id = t.getString("id");
          Uri doc = lib.docs.get(files.optString(id));
          if (doc == null) continue;
          String q = "";
          try (android.os.ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(doc, "r")) {
            q = Imports.quality(pfd.getFileDescriptor(), pfd.getStatSize(), "", 0);
          } catch (Exception ignored) {}
          found.put(id, q);
        }
      } catch (Exception ignored) {}
      runOnUiThread(() -> {
        filling = false;
        if (found.isEmpty() || isDestroyed() || library != lib || saving) return;
        change(() -> {
          for (Map.Entry<String, String> e : found.entrySet()) {
            JSONObject t = lib.live(e.getKey());
            if (t != null && !t.has("quality")) t.put("quality", e.getValue());
          }
        });
      });
    });
  }

  interface Change {
    void apply() throws Exception;
  }

  void change(Change fn) {
    change(fn, null);
  }

  void change(Change fn, Change afterSave) {
    change(fn, afterSave, false);
  }

  // quiet: the page has the change already. It stays as it is and can be used meanwhile.
  boolean quietly;

  void change(Change fn, Change afterSave, boolean quiet) {
    if (saving) return;
    saving = true;
    quietly = quiet;
    generation++;
    if (!quiet) getWindow().addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);
    Library lib = library;
    io.execute(() -> {
      String error = null;
      try {
        fn.apply();
        lib.save();
        if (afterSave != null) afterSave.apply();
      } catch (Exception e) {
        error = "未能儲存。" + e.getMessage();
      }
      String failure = error;
      runOnUiThread(() -> {
        saving = quietly = false;
        if (isDestroyed()) return;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);
        if (failure != null) {
          message(failure);
          displayed = false;
          reload();
        } else {
          Playback player = Playback.instance;
          if (player != null && player.id() != null) {
            if (!lib.view.tracks.containsKey(player.id())) stopService(new Intent(this, Playback.class));
            else {
              String id = player.id();
              player.order.retain(lib.view.tracks.keySet());
              player.index = player.queue.indexOf(id);
              player.lib = lib;
            }
          }
          if (!quiet) render();
        }
      });
    });
  }

  public void onActivityResult(int req, int result, Intent data) {
    super.onActivityResult(req, result, data);
    if (req == 2) {
      if (picker != null) picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
      picker = null;
      return;
    }
    if (result != RESULT_OK || data == null) return;
    if (req == 4) {
      // The import window's "選擇檔案": keep the files here and show their names there.
      List<Uri> picked = new ArrayList<>();
      if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) picked.add(data.getClipData().getItemAt(i).getUri());
      else if (data.getData() != null) picked.add(data.getData());
      if (picked.isEmpty()) return;
      pickedFiles = picked;
      JSONArray names = new JSONArray();
      for (Uri uri : picked) names.put(Imports.displayName(getContentResolver(), uri));
      js("filesPicked(" + names + ")");
      return;
    }
    Uri u = data.getData();
    if (req == 3) {
      String value = pendingLyricsExport;
      pendingLyricsExport = null;
      if (value == null || u == null) return;
      try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
        if (out == null) throw new IOException("無法開啟檔案");
        out.write(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        message("已匯出 LRC 歌詞");
      } catch (Exception e) { message("匯出失敗：" + e.getMessage()); }
      return;
    }
    if (req == 1) {
      try {
        if (!musicTree(u)) {
          message("請選擇 Music 或 Music/LML");
          return;
        }
        getContentResolver().takePersistableUriPermission(u, data.getFlags() & 3);
        prefs.edit().putString("tree", u.toString()).apply();
        displayed = false;
      } catch (Exception e) {
        message("請重新授權");
      }
    }
  }

  void preset(JSONObject data) throws Exception {
    String type = data.getString("type"), id = data.getString("id");
    if (
      !type.equals("artist") && !type.equals("albums") && !type.equals("playlists") && !type.equals("tracks")
    ) throw new IOException("封面類別錯誤");
    byte[] bytes = android.util.Base64.decode(data.getString("jpeg"), android.util.Base64.DEFAULT);
    String name = Library.hash(bytes) + ".jpg";
    if (!library.docs.containsKey("Covers/" + name)) library.write("Covers/" + name, bytes, "image/jpeg");
    if (type.equals("artist")) library.db.getJSONObject("artistCovers").put(id, name);
    else {
      JSONArray records = library.db.getJSONArray(type);
      for (int j = 0; j < records.length(); j++) {
        JSONObject o = records.getJSONObject(j);
        if (id.equals(o.getString("id"))) {
          o.put("cover", name);
          return;
        }
      }
      throw new IOException("找不到專輯");
    }
  }

  final class Bridge {

    @JavascriptInterface
    public String frame() {
      Spectrum spec = spectrum;
      return spec == null ? "" : spec.frame;
    }

    @JavascriptInterface
    public void visual(boolean value) {
      runOnUiThread(() -> {
        wants = value;
        analyze(Playback.instance);
      });
    }

    // The music sites. The page offers more than one only where this method exists.
    @JavascriptInterface
    public void site(boolean on, int top, String id, String url) {
      runOnUiThread(() -> {
        if (isDestroyed()) return;
        try {
          if (on) music.show(id, url, top);
          else music.hide();
        } catch (Exception e) {
          message(String.valueOf(e.getMessage()));
        }
      });
    }

    // Touches within it stay with LML's page while a site is open.
    @JavascriptInterface
    public void siteHole(int left, int top, int right, int bottom) {
      runOnUiThread(() -> music.hole.set(left, top, right, bottom));
    }

    @JavascriptInterface
    public void musicCover(boolean on) {
      runOnUiThread(() -> music.cover(on));
    }

    @JavascriptInterface
    public void musicBack() {
      runOnUiThread(() -> music.back());
    }

    @JavascriptInterface
    public void send(String action, String data) {
      runOnUiThread(() -> {
        try {
          if (!isDestroyed()) {
            // These take their turn: a library being saved is ready in a moment.
            boolean waits = action.matches("backup[A-Z][a-z]+|restore|freshLibrary|refetch");
            boolean held = saving && !action.matches(
              "focus|rotation|volume|play|toggle|queue|prev|next|shuffle|repeat|jump|seek|playNext|reorder|lrclib|openLink|site[A-Z][a-z]+|audioInfo|backups|missingSongs"
            );
            // Lyrics being saved take a moment only: what was asked for meanwhile waits for them.
            if (held && (quietly || waits)) handler.postDelayed(() -> send(action, data), 120);
            else if (held) message("正在處理曲庫，請稍候");
            else command(action, new JSONObject(data));
          }
        } catch (Exception e) {
          message("操作未完成。" + e.getMessage());
        }
      });
    }
  }

  // The page cannot reach the network (setBlockNetworkLoads), so LRCLIB lookups go through
  // here: only its get and search endpoints, answered to lrclibDone(request, status, body).
  void lrclib(JSONObject data) {
    String request = data.optString("request"), path = data.optString("path");
    JSONObject params = data.optJSONObject("params");
    new Thread(() -> {
      int status = 0;
      String body = "";
      try {
        if (!path.equals("get") && !path.equals("search")) throw new IOException("bad path");
        Uri.Builder url = Uri.parse("https://lrclib.net/api/" + path).buildUpon();
        if (params != null) for (Iterator<String> it = params.keys(); it.hasNext();) {
          String name = it.next();
          url.appendQueryParameter(name, params.optString(name));
        }
        javax.net.ssl.HttpsURLConnection con = (javax.net.ssl.HttpsURLConnection) new java.net.URL(url.build().toString()).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(20000);
        con.setRequestProperty("User-Agent", "LML Local Music Library");
        status = con.getResponseCode();
        if (status == 200) try (InputStream in = con.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
          byte[] buf = new byte[16384];
          int n;
          while ((n = in.read(buf)) != -1) {
            if (out.size() + n > 4000000) throw new IOException("too large");
            out.write(buf, 0, n);
          }
          body = out.toString("UTF-8");
        }
        con.disconnect();
      } catch (Exception e) {
        status = 0;
        body = "";
      }
      final String reply = "lrclibDone(" + JSONObject.quote(request) + "," + status + "," + JSONObject.quote(body) + ")";
      runOnUiThread(() -> js(reply));
    }).start();
  }

  // What a song's file is made of, in the form the desktop's ffprobe gives it.
  void audioInfo(String id) {
    Library lib = library;
    new Thread(() -> {
      JSONObject d = new JSONObject();
      try {
        JSONObject song = lib.view.tracks.get(id);
        String file = lib.root.getJSONObject("files").optString(id);
        d.put("ext", file.substring(file.lastIndexOf('.') + 1).toUpperCase(Locale.ROOT));
        if (song != null) d.put("seconds", song.optDouble("seconds", 0)).put("quality", song.optString("quality"));
        Uri doc = lib.docs.get(file);
        if (doc != null) try (ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(doc, "r")) {
          d.put("size", pfd.getStatSize());
          JSONObject probe = Imports.probe(pfd.getFileDescriptor());
          if (probe != null) d.put("probe", probe);
        }
      } catch (Exception ignored) {
        // The page shows what is known.
      }
      runOnUiThread(() -> js("audioInfoIn(" + JSONObject.quote(id) + "," + d + ")"));
    }).start();
  }

  // ---- Copies of the library (Backup.java) and songs whose file is gone.
  String page(Library lib) throws Exception {
    return new Backup(lib).list() + "," + Backup.missing(lib).length();
  }

  // The list as it is now, and why something was not done.
  void copies(Library lib, Change fn, String done) {
    io.execute(() -> {
      String note = done;
      try {
        fn.apply();
      } catch (Exception e) {
        note = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
      }
      String told = note;
      try {
        String now = page(lib);
        runOnUiThread(() -> {
          js("backupsIn(" + now + ")");
          if (told != null) message(told);
        });
      } catch (Exception e) {
        runOnUiThread(() -> message("無法讀取備份。" + e.getMessage()));
      }
    });
  }

  String triedToday = "";

  // The day's own copy, a while after LML was opened. Nothing is said when all is well.
  final Runnable daily = () -> {
    Library lib = library;
    if (lib == null || lib.lost || isDestroyed() || triedToday.equals(Backup.today())) return;
    triedToday = Backup.today();
    io.execute(() -> {
      try {
        new Backup(lib).daily();
      } catch (Exception e) {
        runOnUiThread(() -> message("曲庫備份失敗。" + e.getMessage()));
      }
    });
  };

  void refetch(List<String> ids) {
    if (saving) return;
    Library lib = library;
    saving = true;
    generation++;
    io.execute(() -> {
      Downloader.reset();
      String note;
      boolean fine = false;
      int bad = 0;
      Downloader d = null;
      try {
        d = new Downloader(this, lib, new JSONObject());
        bad = d.refetch(ids);
        note = "已重新下載 " + d.count + " 首" + (bad > 0 ? "，" + bad + " 首無法下載" : "");
        fine = true;
      } catch (Downloader.Cancelled stop) {
        note = "已取消，已完成 " + d.count + " 首";
      } catch (Exception e) {
        note = "下載失敗 · " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
      }
      Downloader.reset();
      String told = note;
      boolean ok = fine, some = bad > 0;
      runOnUiThread(() -> {
        saving = displayed = false;
        if (isDestroyed()) return;
        js("downloadProgress(" + JSONObject.quote(told) + ",true," + ok + ")");
        // What could not be fetched again is listed with the reason.
        if (some) js("missingSongs()");
        reload();
      });
    });
  }

  boolean copyCommand(String key, JSONObject data) throws Exception {
    Library lib = library;
    switch (key) {
      case "backups":
        new Thread(() -> {
          try {
            String now = page(lib);
            runOnUiThread(() -> js("backupsIn(" + now + ")"));
          } catch (Exception e) {
            runOnUiThread(() -> message("無法讀取備份。" + e.getMessage()));
          }
        }).start();
        return true;
      case "missingSongs": {
        String gone = Backup.missing(lib).toString();
        js("missingSongsIn(" + gone + ")");
        return true;
      }
      case "backupNow":
        copies(lib, () -> new Backup(lib).make(true), "已備份曲庫");
        return true;
      case "backupDelete": {
        String file = data.getString("file");
        copies(lib, () -> new Backup(lib).delete(file), "已刪除備份");
        return true;
      }
      case "backupLook": {
        String file = data.getString("file");
        io.execute(() -> {
          try {
            String look = new Backup(lib).look(file).toString();
            runOnUiThread(() -> js("backupLooked(" + JSONObject.quote(file) + "," + look + ")"));
          } catch (Exception e) {
            copies(lib, () -> { throw e; }, null);
          }
        });
        return true;
      }
      case "restore":
      case "freshLibrary": {
        String file = key.equals("restore") ? data.getString("file") : null;
        change(() -> new Backup(lib).restore(file), () -> {
          int gone = Backup.missing(lib).length();
          runOnUiThread(() -> js("libraryRestored(" + JSONObject.quote(file == null ? "已建立新的曲庫" : "已還原曲庫") + "," + gone + ")"));
        });
        return true;
      }
      case "refetch": {
        JSONArray given = new JSONArray(data.getString("value"));
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < given.length(); i++) ids.add(given.getString(i));
        refetch(ids);
        return true;
      }
    }
    return false;
  }

  void command(String key, JSONObject data) throws Exception {
    if (key.equals("openLink")) {
      // About page links: only https pages on the hosts it shows, opened in the browser.
      Uri link = Uri.parse(data.optString("url"));
      if ("https".equals(link.getScheme()) && Arrays.asList("github.com", "ffmpeg.org", "lrclib.net").contains(link.getHost()))
        startActivity(new Intent(Intent.ACTION_VIEW, link));
      return;
    }
    if (key.equals("lrclib")) {
      lrclib(data);
      return;
    }
    if (music.command(key, data)) return;
    if (key.equals("volume")) {
      // LML's own volume. Kept so the player starts at it when the page is not there.
      float value = (float) Math.max(0, Math.min(1, data.optDouble("value", 1)));
      getSharedPreferences("local", 0).edit().putFloat("volume", value).apply();
      if (Playback.instance != null) Playback.instance.volume(value);
      return;
    }
    if (key.equals("rotation")) {
      setRequestedOrientation(data.optBoolean("open") ? 10 : 1);
      return;
    }
    if (key.equals("focus")) {
      focus(data.optBoolean("on"));
      return;
    }
    if (key.equals("choose")) {
      startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(67)
        .putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,
          android.provider.DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Music")), 1);
      return;
    }
    if (key.equals("reload")) {
      displayed = false;
      reload();
      return;
    }
    if (library == null) return;
    if (copyCommand(key, data)) return;
    if (library.lost) return;
    Playback p = Playback.instance;
    switch (key) {
      case "demo":
        demo();
        break;
      case "download":
        download(data, null);
        break;
      case "cancelDownload":
        if (saving) Downloader.cancel();
        break;
      case "pauseDownload":
        Downloader.pause(saving && "pause".equals(data.optString("mode")));
        js("downloadPausedChanged(" + Downloader.paused + ")");
        break;
      case "pickFiles":
        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
          .setType("audio/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), 4);
        break;
      case "importFiles": {
        if (saving) {
          message("請等候目前的下載或匯入完成");
          break;
        }
        if (pickedFiles == null || pickedFiles.isEmpty()) {
          js("downloadProgress('請先選擇檔案',true,false)");
          break;
        }
        List<Uri> chosen = pickedFiles;
        pickedFiles = null;
        download(data.put("picked", true), chosen);
        break;
      }
      case "exportLyrics":
        pendingLyricsExport = data.getString("value");
        startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
          .setType("text/plain").putExtra(Intent.EXTRA_TITLE, data.optString("name", "lyrics.lrc").replaceAll("[/\\\\]", "_")), 3);
        break;
      case "readLyrics": {
        final String lyricKey = data.getString("key");
        Library source = library;
        io.execute(() -> {
          try {
            String text = source.readLyrics(lyricKey);
            runOnUiThread(() -> js("Lyrics.loaded(" + JSONObject.quote(lyricKey) + "," + JSONObject.quote(text) + ")"));
          } catch (Exception failure) {
            runOnUiThread(() -> message("無法讀取歌詞"));
          }
        });
        break;
      }
      case "audioInfo":
        audioInfo(data.getString("id"));
        break;
      case "lyrics":
        change(() -> {
          JSONObject song = library.live(data.getString("id"));
          if (song == null) return;
          // Lyrics found automatically never replace lyrics the song already has.
          if (data.optBoolean("onlyEmpty") && !song.optString("lyrics").isEmpty()) return;
          song.put("lyrics", data.getString("value"));
        }, null, true);
        break;
      case "play":
        ArrayList<String> ids = new ArrayList<>();
        JSONArray list = data.getJSONArray("ids");
        for (int i = 0; i < list.length(); i++) {
          String id = list.getString(i);
          if (library.song(id) != null) ids.add(id);
        }
        if (ids.isEmpty()) return;
        int index = Math.max(0, ids.indexOf(data.optString("id")));
        int offset = data.optBoolean("resume") && ids.get(index).equals(prefs.getString("song", ""))
          ? prefs.getInt("offset", 0)
          : 0;
        ArrayList<String> order = new ArrayList<>();
        JSONArray pending = data.optJSONArray("order");
        if (pending != null) for (int n = 0; n < pending.length(); n++) order.add(pending.getString(n));
        startForegroundService(
          new Intent(this, Playback.class)
            .setAction("start")
            .putStringArrayListExtra("queue", ids)
            .putStringArrayListExtra("order", order)
            .putExtra("index", index)
            .putExtra("offset", data.optInt("offset", offset))
            .putExtra("paused", data.optBoolean("paused"))
            .putExtra("shuffle", data.optBoolean("shuffle"))
            .putExtra("repeat", data.optInt("repeat"))
        );
        break;
      case "queue":
        js("showQueue(" + (p == null ? "null" : new JSONArray(p.queue).toString()) + ")");
        break;
      case "jump":
        if (p != null) p.jump(data.getString("id"));
        break;
      case "playNext":
        if (p != null) p.playNext(data.getString("id"));
        break;
      case "reorder":
        if (p != null) {
          ArrayList<String> moved = new ArrayList<>();
          JSONArray given = data.getJSONArray("ids");
          for (int n = 0; n < given.length(); n++) moved.add(given.getString(n));
          p.reorder(moved, data.optInt("from", -1), data.optInt("to", -1));
        }
        break;
      case "preset":
        change(() -> preset(data));
        break;
      case "deleteRecords":
        // Commit the index before deleting files. Never delete a path still referenced by another track.
        Library deleting = library;
        ArrayList<String> removedPaths = new ArrayList<>();
        change(() -> deleting.detachRecords(data, removedPaths), () -> deleting.deleteUnreferenced(removedPaths));
        break;
      case "save":
        change(() -> {
          for (String name : new String[] { "playlists", "albums", "tracks", "singles", "artistCovers" }) if (
            data.has(name)
          ) library.db.put(name, data.get(name));
          if (data.has("preset")) preset(data.getJSONObject("preset"));
        });
        break;
      default:
        if (p == null) return;
        switch (key) {
          case "toggle":
            p.toggle();
            break;
          case "next":
            p.step(1);
            break;
          case "prev":
            p.step(-1);
            break;
          case "seek":
            p.seek(data.getInt("ms"));
            stopSpectrum();
            break;
          case "shuffle":
            p.toggleShuffle();
            break;
          case "repeat":
            p.repeat = (p.repeat + 1) % 3;
            break;
        }
    }
  }
}
