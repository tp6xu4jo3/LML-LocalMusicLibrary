package local.lml.player;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;

final class Library {

  final ContentResolver resolver;
  final Uri tree;
  final Catalog catalog;
  // root/db belong to the io thread. The UI, the WebView and the playback service read only
  // View: copies of the songs and their paths, published together after each save.
  static final class View {
    final Map<String, JSONObject> tracks;
    final Map<String, String> files, covers;

    View(Map<String, JSONObject> tracks, Map<String, String> files, Map<String, String> covers) {
      this.tracks = Collections.unmodifiableMap(tracks);
      this.files = Collections.unmodifiableMap(files);
      this.covers = Collections.unmodifiableMap(covers);
    }
  }

  final Map<String, Uri> docs = Collections.synchronizedMap(new HashMap<>());
  volatile View view = new View(new HashMap<>(), new HashMap<>(), new HashMap<>());
  JSONObject root, db;
  String base, edit;
  // The index cannot be read, or is gone while there are copies of it (Backup.java).
  boolean lost;
  int installed;
  String versionName = "";

  Library(Context ctx, Uri tree) throws Exception {
    this.tree = tree;
    resolver = ctx.getContentResolver();
    android.content.pm.PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
    installed = info.versionCode;
    if (info.versionName != null) versionName = info.versionName;
    String id = DocumentsContract.getTreeDocumentId(tree);
    if (id.endsWith(":Music")) {
      list("", id);
      Uri lml = docs.get("LML");
      if (lml == null) lml = DocumentsContract.createDocument(
        resolver, DocumentsContract.buildDocumentUriUsingTree(tree, id),
        DocumentsContract.Document.MIME_TYPE_DIR, "LML");
      if (lml == null) throw new IOException("無法建立 Music/LML");
      id = DocumentsContract.getDocumentId(lml);
      docs.clear();
    }
    if (!id.endsWith(":Music/LML")) throw new IOException("請選擇內部儲存空間的 Music/LML");
    list("", id);
    home = id;
    for (String dir : new String[] { "State", "Audio", "Covers", "Lyrics", "Updates" }) {
      if (!docs.containsKey(dir)) folder(dir);
      list(dir + "/", DocumentsContract.getDocumentId(docs.get(dir)));
    }
    if (docs.containsKey("Backups")) list("Backups/", DocumentsContract.getDocumentId(docs.get("Backups")));
    for (String dir : new String[] { "Audio", "Covers" }) {
      if (!docs.containsKey(dir + "/.nomedia")) {
        try {
          write(dir + "/.nomedia", new byte[0], "application/octet-stream");
        } catch (Exception ignored) {
          // Some document providers hide dot files or deny their creation.
        }
      }
    }
    catalog = new Catalog(ctx, id);
    base = latestName("pc");
    edit = latestName("edit");
    root = catalog.load(base,edit);
    if(root == null) {
      root = latest("pc");
      JSONObject phone = latest("edit");
      if (
        phone != null &&
        (root == null ||
          phone.getJSONObject("library").optLong("modified") >
          root.getJSONObject("library").optLong("modified"))
      ) root = phone;
      if (root == null) {
        lost = !Backup.names(docs, "library|manual|before").isEmpty();
        if (
          !lost && docs.keySet().stream().anyMatch(k -> k.startsWith("State/pc-") || k.startsWith("State/edit-"))
        ) throw new IOException("曲庫索引不完整");
        root = new JSONObject(
          "{\"files\":{},\"library\":{\"version\":1,\"modified\":0,\"artistCovers\":{},\"tracks\":[],\"albums\":[],\"singles\":[],\"playlists\":[]}}"
        );
      }
      db = root.getJSONObject("library");
      prune();
      storeLyrics();
      if (!lost) catalog.store(root,base,edit);
    }
    db = root.getJSONObject("library");
    rebuildTracks();
    String marker = "State/installed-" + installed + ".txt";
    if (!docs.containsKey(marker)) write(marker, new byte[] { 49 }, "text/plain");
  }

  private final String home;

  void folder(String name) throws Exception {
    Uri made = DocumentsContract.createDocument(
      resolver, DocumentsContract.buildDocumentUriUsingTree(tree, home), DocumentsContract.Document.MIME_TYPE_DIR, name);
    if (made == null) throw new IOException("無法建立 " + name);
    docs.put(name, made);
  }

  void rebuildTracks() throws Exception {
    Map<String, JSONObject> songs = new LinkedHashMap<>();
    JSONArray list = db.getJSONArray("tracks");
    for (int i = 0; i < list.length(); i++) {
      JSONObject t = list.getJSONObject(i);
      songs.put(t.getString("id"), new JSONObject(t.toString()));
    }
    Map<String, String> paths = new HashMap<>();
    JSONObject stored = root.getJSONObject("files");
    for (Iterator<String> it = stored.keys(); it.hasNext();) {
      String id = it.next();
      paths.put(id, stored.getString(id));
    }
    Map<String, String> art = new HashMap<>();
    JSONArray albums = db.optJSONArray("albums");
    for (int i = 0; i < albums.length(); i++) {
      JSONObject a = albums.optJSONObject(i);
      JSONArray entries = a.optJSONArray("entries");
      for (int j = 0; j < entries.length(); j++) art.put(
        entries.optJSONObject(j).optString("trackId"),
        a.optString("cover", "")
      );
    }
    view = new View(songs, paths, art);
  }

  // The live song record on the io thread; changes become visible to readers after save().
  JSONObject live(String id) throws Exception {
    JSONArray list = db.getJSONArray("tracks");
    for (int i = 0; i < list.length(); i++) if (id.equals(list.getJSONObject(i).optString("id"))) return list.getJSONObject(i);
    return null;
  }

  void addTrack(JSONObject t, String path) throws Exception {
    root.getJSONObject("files").put(t.getString("id"), path);
    db.getJSONArray("tracks").put(t);
  }

  // Drops only references whose track no longer exists, so an old snapshot can still be opened.
  void prune() throws Exception {
    Set<String> known = new HashSet<>();
    JSONArray songs = db.getJSONArray("tracks");
    for (int i = 0; i < songs.length(); i++) known.add(songs.getJSONObject(i).getString("id"));
    JSONArray singles = db.getJSONArray("singles"), kept = new JSONArray();
    for (int i = 0; i < singles.length(); i++) if (known.contains(singles.getString(i))) kept.put(singles.getString(i));
    db.put("singles", kept);
    for (String kind : new String[] { "albums", "playlists" }) {
      JSONArray groups = db.getJSONArray(kind);
      for (int i = 0; i < groups.length(); i++) {
        JSONObject g = groups.getJSONObject(i);
        boolean album = kind.equals("albums");
        JSONArray items = g.getJSONArray(album ? "entries" : "trackIds"), next = new JSONArray();
        for (int j = 0; j < items.length(); j++) if (
          known.contains(album ? items.getJSONObject(j).getString("trackId") : items.getString(j))
        ) next.put(items.get(j));
        g.put(album ? "entries" : "trackIds", next);
      }
    }
  }

  // Refuses a snapshot SQLite would reject, before anything is written to Music/LML.
  void validate() throws Exception {
    Set<String> known = new HashSet<>();
    JSONObject paths = root.getJSONObject("files");
    JSONArray songs = db.getJSONArray("tracks");
    for (int i = 0; i < songs.length(); i++) {
      String id = songs.getJSONObject(i).getString("id");
      if (!known.add(id) || !paths.has(id)) throw new IOException("曲庫資料不一致，未儲存");
    }
    JSONArray singles = db.getJSONArray("singles");
    for (int i = 0; i < singles.length(); i++) if (!known.contains(singles.getString(i))) throw new IOException(
      "曲庫資料不一致，未儲存"
    );
    for (String kind : new String[] { "albums", "playlists" }) {
      JSONArray groups = db.getJSONArray(kind);
      for (int i = 0; i < groups.length(); i++) {
        JSONObject g = groups.getJSONObject(i);
        boolean album = kind.equals("albums");
        JSONArray items = g.getJSONArray(album ? "entries" : "trackIds");
        for (int j = 0; j < items.length(); j++) if (
          !known.contains(album ? items.getJSONObject(j).getString("trackId") : items.getString(j))
        ) throw new IOException("曲庫資料不一致，未儲存");
      }
    }
  }

  Uri song(String id) {
    String path = view.files.get(id);
    return path == null ? null : docs.get(path);
  }

  // Songs whose file is on the phone.
  Set<String> playable() {
    Set<String> found = new LinkedHashSet<>();
    for (String id : view.tracks.keySet()) if (song(id) != null) found.add(id);
    return found;
  }

  int latestUpdate() {
    int latest = installed;
    synchronized (docs) {
      for (String k : docs.keySet()) if (k.matches("Updates/LML-[0-9]{1,9}[.]apk")) latest = Math.max(
        latest,
        Integer.parseInt(k.replaceAll("[^0-9]", ""))
      );
    }
    return latest;
  }

  Uri cover(JSONObject t) {
    String id = t.optString("id"), key = t.optString("cover", "");
    if (key.isEmpty() || key.equals("null")) key = view.covers.getOrDefault(id, "");
    if (key.isEmpty() || key.equals("null")) key = db
      .optJSONObject("artistCovers")
      .optString(t.optString("artist"), "");
    return docs.get("Covers/" + key);
  }

  boolean hasNewIndex() throws Exception {
    Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(
      tree,
      DocumentsContract.getDocumentId(docs.get("State"))
    );
    try (Cursor c = resolver.query(children, new String[] { "document_id", "_display_name" }, null, null, null)) {
      if (c != null) while (c.moveToNext()) {
        String key = "State/" + c.getString(1);
        if (
          key.matches("State/pc-[0-9]{13}-[a-f0-9]{64}[.]json") &&
          (base == null || key.compareTo(base) > 0) &&
          intact(key, DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)))
        ) return true;
      }
    }
    return false;
  }

  void list(String prefix, String id) throws Exception {
    Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
    try (
      Cursor c = resolver.query(children, new String[] { "document_id", "_display_name" }, null, null, null)
    ) {
      if (c == null) throw new IOException("無法讀取手機資料夾");
      while (c.moveToNext()) docs.put(
        prefix + c.getString(1),
        DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0))
      );
    }
  }

  static String hash(byte[] bytes) throws Exception {
    StringBuilder result = new StringBuilder();
    for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes)) result.append(
      String.format(Locale.US, "%02x", b & 255)
    );
    return result.toString();
  }

  byte[] read(Uri uri) throws Exception {
    try (
      InputStream in = resolver.openInputStream(uri);
      ByteArrayOutputStream out = new ByteArrayOutputStream()
    ) {
      byte[] block = new byte[32768];
      int n;
      while ((n = in.read(block)) != -1) {
        out.write(block, 0, n);
        if (out.size() > 16000000) throw new IOException("資料過大");
      }
      return out.toByteArray();
    }
  }

  // A state file counts only when its content matches the hash in its name; a partial or
  // oversized file left by an interrupted transfer is skipped instead of blocking every save.
  boolean intact(String key, Uri uri) {
    try {
      return uri != null && key.endsWith(hash(read(uri)) + ".json");
    } catch (Exception e) {
      return false;
    }
  }

  String latestName(String kind) {
    String pattern = "State/" + kind + "-[0-9]{13}-[a-f0-9]{64}[.]json";
    TreeSet<String> names;
    synchronized (docs) { names = new TreeSet<>(docs.keySet()); }
    for (String key : names.descendingSet()) if (key.matches(pattern) && intact(key, docs.get(key))) return key;
    return null;
  }

  JSONObject latest(String kind) throws Exception {
    String key = latestName(kind);
    if (key == null) return null;
    if (kind.equals("pc")) base = key;
    else edit = key;
    return new JSONObject(new String(read(docs.get(key)), "UTF-8"));
  }

  void write(String path, byte[] data, String type) throws Exception {
    int slash = path.indexOf('/');
    Uri target = DocumentsContract.createDocument(
      resolver,
      docs.get(path.substring(0, slash)),
      type,
      path.substring(slash + 1)
    );
    if (target == null) throw new IOException("請重新授權 Music/LML");
    try {
      try (OutputStream out = resolver.openOutputStream(target, "wt")) {
        out.write(data);
      }
      if (!Arrays.equals(data, read(target))) throw new IOException("手機寫入驗證失敗");
    } catch (Exception e) {
      try { DocumentsContract.deleteDocument(resolver, target); } catch (Exception ignored) {}
      throw e;
    }
    docs.put(path, target);
  }

  void detachRecords(JSONObject data, List<String> removedPaths) throws Exception {
    JSONArray ids = data.getJSONArray("ids");
    Set<String> removed = new HashSet<>();
    for (int i = 0; i < ids.length(); i++) {
      String id = ids.getString(i);
      if (!view.tracks.containsKey(id)) throw new IOException("歌曲已變更，請重新整理");
      removed.add(id);
    }
    JSONArray next = data.getJSONArray("tracks");
    Set<String> remaining = new HashSet<>();
    for (int i = 0; i < next.length(); i++) remaining.add(next.getJSONObject(i).getString("id"));
    Set<String> expected = new HashSet<>(view.tracks.keySet());
    expected.removeAll(removed);
    if (!remaining.equals(expected)) throw new IOException("歌曲已變更，請重新整理");
    JSONObject files = root.getJSONObject("files");
    for (String id : removed) {
      String path = files.optString(id);
      if (path.matches("Audio/[a-f0-9]{64}[.][a-z0-9]+") && !removedPaths.contains(path)) removedPaths.add(path);
      files.remove(id);
    }
    for (String name : new String[] { "playlists", "albums", "tracks", "singles" }) db.put(name, data.get(name));
  }

  void deleteUnreferenced(List<String> paths) throws Exception {
    JSONObject files = root.getJSONObject("files");
    Set<String> referenced = new HashSet<>();
    for (Iterator<String> it = files.keys(); it.hasNext();) referenced.add(files.getString(it.next()));
    List<String> failed = new ArrayList<>();
    for (String path : paths) {
      if (referenced.contains(path)) continue;
      Uri uri = docs.get(path);
      if (uri == null) continue;
      try {
        if (!DocumentsContract.deleteDocument(resolver, uri)) throw new IOException("刪除失敗");
        docs.remove(path);
      } catch (Exception e) { failed.add(path); }
    }
    if (!failed.isEmpty()) throw new IOException("曲庫已更新，但 " + failed.size() + " 個音檔未能刪除，請檢查 Music/LML/Audio");
  }

  String readLyrics(String key) throws Exception {
    if (!key.matches("sha256:[a-f0-9]{64}")) throw new IOException("歌詞識別碼無效");
    Uri file = docs.get("Lyrics/" + key.substring(7) + ".json");
    if (file == null) throw new IOException("找不到歌詞");
    byte[] data = read(file);
    if (!key.equals("sha256:" + hash(data))) throw new IOException("歌詞驗證失敗");
    return new String(data, "UTF-8");
  }

  void storeLyrics() throws Exception {
    JSONArray songs = db.getJSONArray("tracks");
    for (int i = 0; i < songs.length(); i++) {
      JSONObject song = songs.getJSONObject(i);
      if (song.isNull("lyrics")) continue;
      String text = song.getString("lyrics");
      if (text.isEmpty() || text.startsWith("sha256:")) continue;
      byte[] bytes = text.getBytes("UTF-8");
      String id = hash(bytes), path = "Lyrics/" + id + ".json";
      if (!docs.containsKey(path)) write(path, bytes, "application/json");
      readLyrics("sha256:" + id);
      song.put("lyrics", "sha256:" + id);
    }
  }

  void save() throws Exception {
    storeLyrics();
    String last = base, old = edit;
    list("State/", DocumentsContract.getDocumentId(docs.get("State")));
    base=latestName("pc");
    edit=latestName("edit");
    if (!Objects.equals(base, last) || !Objects.equals(edit, old)) throw new IOException(
      "資料已同步，請重新編輯"
    );
    validate();
    long now = Math.max(System.currentTimeMillis(), db.optLong("modified") + 1);
    db.put("modified", now);
    byte[] b = root.toString().getBytes("UTF-8");
    String next = "State/edit-" + now + "-" + hash(b) + ".json";
    write(next, b, "application/json");
    try {
      catalog.store(root, base, next);
    } catch (Exception e) {
      // Without the catalog the snapshot must not become the newest edit, or every launch would fail on it.
      try {
        DocumentsContract.deleteDocument(resolver, docs.get(next));
        docs.remove(next);
      } catch (Exception ignored) {}
      throw e;
    }
    edit = next;
    int kept = 0;
    TreeSet<String> names;
    synchronized (docs) { names = new TreeSet<>(docs.keySet()); }
    for (String name : names.descendingSet()) if (
      name.matches("State/edit-[0-9]{13}-[a-f0-9]{64}[.]json") && ++kept > 3
    ) {
      try {
        DocumentsContract.deleteDocument(resolver, docs.get(name));
        docs.remove(name);
      } catch (Exception ignored) {}
    }
    rebuildTracks();
  }
}
