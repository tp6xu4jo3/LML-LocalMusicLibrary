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
  final Map<String, Uri> docs = new HashMap<>();
  final Map<String, JSONObject> tracks = new LinkedHashMap<>();
  final Map<String, String> covers = new HashMap<>();
  JSONObject root, db;
  String base, edit;
  int installed;

  Library(Context ctx, Uri tree) throws Exception {
    this.tree = tree;
    resolver = ctx.getContentResolver();
    installed = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionCode;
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
    for (String dir : new String[] { "State", "Audio", "Covers", "Lyrics", "Updates" }) {
      if (!docs.containsKey(dir)) {
        Uri folder = DocumentsContract.createDocument(
          resolver,
          DocumentsContract.buildDocumentUriUsingTree(tree, id),
          DocumentsContract.Document.MIME_TYPE_DIR,
          dir
        );
        if (folder == null) throw new IOException("無法建立 " + dir);
        docs.put(dir, folder);
      }
      list(dir + "/", DocumentsContract.getDocumentId(docs.get(dir)));
    }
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
        if (
          docs.keySet().stream().anyMatch(k -> k.startsWith("State/pc-") || k.startsWith("State/edit-"))
        ) throw new IOException("曲庫索引不完整");
        root = new JSONObject(
          "{\"files\":{},\"library\":{\"version\":1,\"modified\":0,\"artistCovers\":{},\"tracks\":[],\"albums\":[],\"singles\":[],\"playlists\":[]}}"
        );
      }
      db = root.getJSONObject("library");
      storeLyrics();
      catalog.store(root,base,edit);
    }
    db = root.getJSONObject("library");
    rebuildTracks();
    String marker = "State/installed-" + installed + ".txt";
    if (!docs.containsKey(marker)) write(marker, new byte[] { 49 }, "text/plain");
  }

  void rebuildTracks() throws Exception {
    tracks.clear();
    JSONArray songs = db.getJSONArray("tracks");
    for (int i = 0; i < songs.length(); i++) {
      JSONObject t = songs.getJSONObject(i);
      tracks.put(t.getString("id"), t);
    }
    rebuildCovers();
  }

  void rebuildCovers() {
    covers.clear();
    JSONArray albums = db.optJSONArray("albums");
    for (int i = 0; i < albums.length(); i++) {
      JSONObject a = albums.optJSONObject(i);
      JSONArray entries = a.optJSONArray("entries");
      for (int j = 0; j < entries.length(); j++) covers.put(
        entries.optJSONObject(j).optString("trackId"),
        a.optString("cover", "")
      );
    }
  }

  Uri song(String id) {
    return docs.get(root.optJSONObject("files").optString(id));
  }

  Uri cover(JSONObject t) {
    String id = t.optString("id"), key = t.optString("cover", "");
    if (key.isEmpty() || key.equals("null")) key = covers.getOrDefault(id, "");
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
    try (Cursor c = resolver.query(children, new String[] { "_display_name" }, null, null, null)) {
      if (c != null) while (c.moveToNext()) {
        String key = "State/" + c.getString(0);
        if (
          key.matches("State/pc-[0-9]{13}-[a-f0-9]{64}[.]json") && (base == null || key.compareTo(base) > 0)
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

  String latestName(String kind) {
    String newest=null;
    String pattern="State/"+kind+"-[0-9]{13}-[a-f0-9]{64}[.]json";
    for(String key:docs.keySet())
      if(key.matches(pattern) && (newest==null || key.compareTo(newest)>0))newest=key;
    return newest;
  }

  JSONObject latest(String kind) throws Exception {
    TreeSet<String> names = new TreeSet<>(docs.keySet());
    for (String key : names.descendingSet()) if (
      key.matches("State/" + kind + "-[0-9]{13}-[a-f0-9]{64}[.]json")
    ) {
      byte[] b = read(docs.get(key));
      if (!key.endsWith(hash(b) + ".json")) continue;
      if (kind.equals("pc")) base = key;
      else edit = key;
      return new JSONObject(new String(b, "UTF-8"));
    }
    return null;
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
    try (OutputStream out = resolver.openOutputStream(target, "wt")) {
      out.write(data);
    }
    if (!Arrays.equals(data, read(target))) throw new IOException("手機寫入驗證失敗");
    docs.put(path, target);
  }

  void detachRecords(JSONObject data, List<String> removedPaths) throws Exception {
    JSONArray ids = data.getJSONArray("ids");
    Set<String> removed = new HashSet<>();
    for (int i = 0; i < ids.length(); i++) {
      String id = ids.getString(i);
      if (!tracks.containsKey(id)) throw new IOException("歌曲已變更，請重新整理");
      removed.add(id);
    }
    JSONArray next = data.getJSONArray("tracks");
    Set<String> remaining = new HashSet<>();
    for (int i = 0; i < next.length(); i++) remaining.add(next.getJSONObject(i).getString("id"));
    Set<String> expected = new HashSet<>(tracks.keySet());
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
    long now = Math.max(System.currentTimeMillis(), db.optLong("modified") + 1);
    db.put("modified", now);
    byte[] b = root.toString().getBytes("UTF-8");
    edit = "State/edit-" + now + "-" + hash(b) + ".json";
    write(edit, b, "application/json");
    catalog.store(root,base,edit);
    int kept = 0;
    for (String name : new TreeSet<>(docs.keySet()).descendingSet()) if (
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
