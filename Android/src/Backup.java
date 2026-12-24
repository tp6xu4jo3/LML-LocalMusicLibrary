package local.lml.player;

import android.provider.DocumentsContract;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

// Copies of the library in Music/LML/Backups, as the desktop keeps them (Backup.cs): the first
// opening of a day, on request, and before going back to one. A copy is the index as State has it,
// named with its hash; lyrics and covers are named by content and never overwritten, so the index
// is enough. Runs on the io thread, but for list() and missing(), which only read.
final class Backup {

  static final int KEEP_DAILY = 3, KEEP_BEFORE = 3;
  static final String NAME = "(library|manual|before)-[0-9]{8}-[0-9]{6}-[a-f0-9]{64}[.]json";
  // Why a song could not be fetched again, until it is or LML closes.
  static final Map<String, String> problems = Collections.synchronizedMap(new HashMap<>());

  final Library lib;

  Backup(Library lib) {
    this.lib = lib;
  }

  // Newest first, of these kinds.
  static List<String> names(Map<String, android.net.Uri> docs, String kinds) {
    List<String> found = new ArrayList<>();
    synchronized (docs) {
      for (String key : docs.keySet()) if (key.startsWith("Backups/")) {
        String name = key.substring(8);
        if (name.matches(NAME) && name.matches("(" + kinds + ")-.*")) found.add(name);
      }
    }
    found.sort((a, b) -> b.substring(b.indexOf('-')).compareTo(a.substring(a.indexOf('-'))));
    return found;
  }

  List<String> names(String kinds) {
    return names(lib.docs, kinds);
  }

  static String today() {
    return new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date());
  }

  JSONObject read(String name) throws Exception {
    if (!name.matches(NAME) || !lib.docs.containsKey("Backups/" + name)) throw new IOException("找不到這份備份");
    byte[] data = lib.read(lib.docs.get("Backups/" + name));
    if (!name.endsWith("-" + Library.hash(data) + ".json")) throw new IOException("備份檔案已損壞");
    JSONObject copy = new JSONObject(new String(data, "UTF-8"));
    copy.getJSONObject("files");
    songs(copy);
    return copy;
  }

  static JSONArray songs(JSONObject root) throws JSONException {
    return root.getJSONObject("library").getJSONArray("tracks");
  }

  // The same whatever order its keys are in. When it was saved, and what LML measures by itself,
  // make no other library.
  static void plain(Object o, StringBuilder out) throws JSONException {
    if (o instanceof JSONObject) {
      JSONObject from = (JSONObject) o;
      TreeSet<String> keys = new TreeSet<>();
      for (Iterator<String> it = from.keys(); it.hasNext();) keys.add(it.next());
      out.append('{');
      for (String key : keys) {
        Object value = from.get(key);
        if (key.equals("modified") || key.equals("quality") || value == JSONObject.NULL || "".equals(value)) continue;
        out.append(JSONObject.quote(key)).append(':');
        plain(value, out);
        out.append(',');
      }
      out.append('}');
    } else if (o instanceof JSONArray) {
      JSONArray from = (JSONArray) o;
      out.append('[');
      for (int i = 0; i < from.length(); i++) {
        plain(from.get(i), out);
        out.append(',');
      }
      out.append(']');
    } else if (o instanceof Number) out.append(((Number) o).doubleValue());
    else out.append(JSONObject.quote(String.valueOf(o)));
  }

  static String plain(JSONObject root) throws JSONException {
    StringBuilder out = new StringBuilder();
    plain(root, out);
    return out.toString();
  }

  // Library.write reads back what it wrote, and only then do the oldest go.
  void snap(String kind, int keep) throws Exception {
    if (!lib.docs.containsKey("Backups")) lib.folder("Backups");
    byte[] data = lib.root.toString().getBytes("UTF-8");
    String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
    lib.write("Backups/" + kind + "-" + stamp + "-" + Library.hash(data) + ".json", data, "application/json");
    List<String> all = names(kind);
    for (int i = keep; i < all.size(); i++) try {
      drop(all.get(i));
    } catch (Exception ignored) {
      // It goes with the next copy.
    }
  }

  private void drop(String name) throws Exception {
    if (!DocumentsContract.deleteDocument(lib.resolver, lib.docs.get("Backups/" + name))) throw new IOException("無法刪除備份");
    lib.docs.remove("Backups/" + name);
  }

  void make(boolean asked) throws Exception {
    if (lib.lost) return;
    if (songs(lib.root).length() == 0) {
      if (asked) throw new IOException("曲庫是空的，沒有可備份的內容");
      return;
    }
    List<String> last = names(asked ? "manual" : "library|manual");
    if (!last.isEmpty()) {
      boolean same = false;
      try {
        same = plain(read(last.get(0))).equals(plain(lib.root));
      } catch (Exception damaged) {
        // A damaged copy is no reason to skip a good one.
      }
      if (same && asked) throw new IOException("曲庫和上一份手動備份相同，不需要再備份");
      if (same) return;
    }
    if (asked) snap("manual", Integer.MAX_VALUE);
    else snap("library", KEEP_DAILY);
  }

  void daily() throws Exception {
    for (String name : names("library")) if (name.startsWith("library-" + today())) return;
    make(false);
  }

  void delete(String name) throws Exception {
    if (!name.matches(NAME) || !name.startsWith("manual-") || !lib.docs.containsKey("Backups/" + name)) throw new IOException(
      "找不到這份手動備份"
    );
    drop(name);
  }

  JSONArray list() throws Exception {
    JSONArray out = new JSONArray();
    for (String name : names("library|manual|before")) {
      String[] part = name.split("-");
      String d = part[1], t = part[2];
      JSONObject one = new JSONObject()
        .put("file", name)
        .put("kind", part[0])
        .put("when", d.substring(0, 4) + "/" + d.substring(4, 6) + "/" + d.substring(6) + " " + t.substring(0, 2) + ":" + t.substring(2, 4));
      try {
        count(read(name), one);
      } catch (Exception e) {
        one.put("damaged", true);
      }
      out.put(one);
    }
    return out;
  }

  private static JSONObject count(JSONObject root, JSONObject into) throws JSONException {
    JSONObject db = root.getJSONObject("library");
    return into
      .put("songs", db.getJSONArray("tracks").length())
      .put("albums", db.getJSONArray("albums").length())
      .put("lists", db.getJSONArray("playlists").length());
  }

  boolean here(JSONObject root, JSONObject song) {
    return lib.docs.containsKey(root.optJSONObject("files").optString(song.optString("id")));
  }

  // Where a song came from. Those from before links were kept still have their YouTube id.
  static String source(JSONObject song) {
    String link = song.optString("link");
    if (link.startsWith("https://") && link.length() < 2000 && !link.contains("\"")) return link;
    JSONArray videos = song.optJSONArray("videos");
    for (int i = 0; videos != null && i < videos.length(); i++) if (videos.optString(i).matches("[A-Za-z0-9_-]{11}"))
      return "https://www.youtube.com/watch?v=" + videos.optString(i);
    return null;
  }

  private static void take(JSONObject copy, JSONObject to, JSONObject now, JSONObject from) throws JSONException {
    for (String key : new String[] { "file", "hash", "sourceHash", "quality", "seconds" }) if (from.has(key)) to.put(key, from.get(key));
    if (from.optString("link").startsWith("https://")) to.put("link", from.get("link"));
    copy.getJSONObject("files").put(to.getString("id"), now.getJSONObject("files").getString(from.getString("id")));
  }

  private static boolean same(JSONObject a, JSONObject b) {
    JSONArray x = a.optJSONArray("videos"), y = b.optJSONArray("videos");
    if (x == null || y == null) return false;
    for (int i = 0; i < x.length(); i++) for (int j = 0; j < y.length(); j++) if (x.optString(i).equals(y.optString(j))) return true;
    return false;
  }

  // Songs added since the copy stay, as singles; songs whose file was changed since keep the file.
  // Answers how many were added.
  int mend(JSONObject copy) throws Exception {
    if (lib.lost) return 0;
    JSONObject now = lib.root, db = copy.getJSONObject("library"), was = copy.getJSONObject("files");
    Map<String, JSONObject> known = new HashMap<>();
    JSONArray old = songs(copy), current = songs(now);
    for (int i = 0; i < old.length(); i++) known.put(old.getJSONObject(i).getString("id"), old.getJSONObject(i));
    for (int i = 0; i < current.length(); i++) {
      JSONObject t = current.getJSONObject(i), mine = known.get(t.getString("id"));
      if (mine != null && here(now, t) && !now.getJSONObject("files").getString(t.getString("id")).equals(was.optString(t.getString("id")))) take(copy, mine, now, t);
    }
    // Deleted and downloaded again since the copy: the same song under a new id. The old one takes its file.
    List<JSONObject> gone = new ArrayList<>();
    for (JSONObject t : known.values()) if (!here(copy, t)) gone.add(t);
    int later = 0;
    for (int i = 0; i < current.length(); i++) {
      JSONObject t = current.getJSONObject(i), mine = null;
      if (known.containsKey(t.getString("id")) || !here(now, t)) continue;
      for (JSONObject g : gone) if (same(g, t)) {
        mine = g;
        break;
      }
      if (mine != null) {
        gone.remove(mine);
        take(copy, mine, now, t);
        continue;
      }
      old.put(new JSONObject(t.toString()));
      was.put(t.getString("id"), now.getJSONObject("files").getString(t.getString("id")));
      db.getJSONArray("singles").put(t.getString("id"));
      later++;
    }
    db.put("modified", Math.max(db.optLong("modified"), lib.db.optLong("modified")));
    return later;
  }

  JSONObject look(String name) throws Exception {
    JSONObject copy = read(name);
    int later = mend(copy), lost = 0, again = 0;
    JSONArray all = songs(copy);
    for (int i = 0; i < all.length(); i++) if (!here(copy, all.getJSONObject(i))) {
      lost++;
      if (source(all.getJSONObject(i)) != null) again++;
    }
    return count(copy, new JSONObject())
      .put("later", later)
      .put("lost", lost)
      .put("again", again)
      .put("was", lib.lost ? JSONObject.NULL : count(lib.root, new JSONObject()));
  }

  // name: the copy to go back to, or null to begin a new library in place of a lost one. The
  // caller saves.
  void restore(String name) throws Exception {
    if (name == null && !lib.lost) throw new IOException("曲庫正常，不需要重新建立");
    if (name != null) {
      JSONObject copy = read(name);
      mend(copy);
      JSONArray all = songs(copy);
      for (int i = 0; i < all.length(); i++) {
        JSONObject t = all.getJSONObject(i);
        String text = t.optString("lyrics");
        if (text.startsWith("sha256:") && !lib.docs.containsKey("Lyrics/" + text.substring(7) + ".json")) t.remove("lyrics");
      }
      if (!lib.lost && songs(lib.root).length() > 0) snap("before", KEEP_BEFORE);
      lib.root = copy;
      lib.db = copy.getJSONObject("library");
      lib.prune();
    }
    lib.lost = false;
  }

  // Songs of the library whose file is not on the phone.
  static JSONArray missing(Library lib) throws Exception {
    JSONArray out = new JSONArray();
    Library.View view = lib.view;
    for (JSONObject t : view.tracks.values()) {
      String id = t.getString("id");
      if (lib.song(id) == null) out.put(
        new JSONObject()
          .put("id", id)
          .put("title", t.optString("title", t.optString("name")))
          .put("artist", t.optString("artist"))
          .put("again", source(t) != null)
          .put("problem", problems.get(id))
      );
    }
    return out;
  }
}
