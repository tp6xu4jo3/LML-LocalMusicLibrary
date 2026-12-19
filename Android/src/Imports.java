package local.lml.player;

import android.content.Context;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

final class Imports {

  final Context context;
  final Library lib;
  static final String BASE = "https://tp6xu4jo3.github.io/LML-LocalMusicLibrary/sample/";

  Imports(Context ctx, Library library) {
    context = ctx;
    lib = library;
  }

  InputStream fetch(String link) throws Exception {
    URL url = new URL(link);
    if (!url.getProtocol().equals("https")) throw new IOException("只支援 HTTPS");
    HttpsURLConnection con = (HttpsURLConnection) url.openConnection();
    con.setConnectTimeout(15000);
    con.setReadTimeout(30000);
    if (con.getResponseCode() != 200) throw new IOException("無法取得音檔 " + con.getResponseCode());
    return con.getInputStream();
  }

  static String hex(byte[] bytes) {
    StringBuilder out = new StringBuilder();
    for (byte b : bytes) out.append(String.format(Locale.US, "%02x", b & 255));
    return out.toString();
  }

  static String uid() {
    return UUID.randomUUID().toString().replace("-", "");
  }

  int imported, duplicates;
  final List<String> failed = new ArrayList<>();

  // Files the user picked: one bad file is reported and the rest of the batch still goes in.
  String runFiles(List<Uri> files) throws Exception {
    JSONObject options = new JSONObject().put("picked", true);
    for (Uri uri : files) {
      try {
        run(options, Collections.singletonList(uri));
      } catch (Exception e) {
        failed.add(displayName(uri) + "（" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()) + "）");
      }
    }
    String note = "已匯入 " + imported + " 首";
    if (duplicates > 0) note += "，" + duplicates + " 首已在音樂庫";
    if (!failed.isEmpty()) note += "，" + failed.size() + " 個檔案無法匯入：" + String.join("、", failed.subList(0, Math.min(3, failed.size()))) + (failed.size() > 3 ? "…" : "");
    return note;
  }

  String displayName(Uri uri) {
    try (android.database.Cursor c = lib.resolver.query(uri, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
      if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
    } catch (Exception ignored) {}
    String last = uri.getLastPathSegment();
    return last == null ? "檔案" : last.replaceFirst("^.*/", "");
  }

  // An album tag puts the song in the album of that name and artist, made if it is missing.
  void tagAlbum(String id, String title, String artist) throws Exception {
    JSONArray albums = lib.db.getJSONArray("albums");
    JSONObject album = null;
    for (int i = 0; i < albums.length() && album == null; i++) {
      JSONObject a = albums.getJSONObject(i);
      if (title.equals(a.optString("title")) && artist.equals(a.optString("artist"))) album = a;
    }
    if (album == null) {
      album = new JSONObject().put("id", uid()).put("title", title).put("artist", artist).put("year", 0).put("entries", new JSONArray());
      albums.put(album);
    }
    JSONArray entries = album.getJSONArray("entries");
    entries.put(new JSONObject().put("number", entries.length() + 1).put("trackId", id));
  }

  void run(JSONObject options, List<Uri> local) throws Exception {
    boolean picked = options.optBoolean("picked");
    boolean demo = options.optBoolean("demo");
    JSONArray songs = null;
    if (demo) {
      try (InputStream in = fetch(BASE + "album.json"); Scanner reader = new Scanner(in, "UTF-8")) {
        options = new JSONObject(reader.useDelimiter("\\A").next());
        songs = options.getJSONArray("tracks");
      }
    }
    JSONArray urls = options.optJSONArray("urls");
    int count = demo ? songs.length() : local != null ? local.size() : urls.length();
    String album = options.optString("album", options.optString("title", "")).trim();
    String artist = options.optString("artist", "");
    JSONArray entries = new JSONArray();
    Set<String> added = new HashSet<>();
    for (int i = 0; i < count; i++) {
      if (demo && context instanceof Home) {
        final int percent = 100 * i / Math.max(1, count);
        Home activity = (Home) context;
        activity.runOnUiThread(() -> activity.js("demoProgress(" + percent + ")"));
      }
      JSONObject sample = demo ? songs.getJSONObject(i) : null;
      Uri uri = local != null
        ? local.get(i)
        : Uri.parse(demo ? BASE + sample.getString("file") : urls.getString(i));
      File temp = File.createTempFile("music", ".part", context.getCacheDir());
      try {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (
          InputStream input = local != null ? lib.resolver.openInputStream(uri) : fetch(uri.toString());
          OutputStream out = new FileOutputStream(temp)
        ) {
          byte[] buf = new byte[65536];
          int n;
          long size = 0;
          while ((n = input.read(buf)) != -1) {
            if ((size += n) > 536870912) throw new IOException("音檔超過 512 MiB");
            digest.update(buf, 0, n);
            out.write(buf, 0, n);
          }
        }
        String hash = hex(digest.digest());
        if (demo && !hash.equals(sample.getString("sha256"))) throw new IOException("下載驗證失敗");
        MediaMetadataRetriever media = new MediaMetadataRetriever();
        String title, ext, mime, performer, tagAlbum = "";
        double seconds;
        try {
          media.setDataSource(temp.getPath());
          mime = media.extractMetadata(12);
          if (
            !"yes".equals(media.extractMetadata(16)) || "yes".equals(media.extractMetadata(17))
          ) throw new IOException(picked ? "不是音訊檔" : "請提供音檔直連");
          String length = media.extractMetadata(9);
          if (length == null) throw new IOException("無法讀取音檔長度");
          seconds = Long.parseLong(length) / 1000.0;
          title = demo ? sample.getString("title") : media.extractMetadata(7);
          performer = artist.isEmpty() ? media.extractMetadata(2) : artist;
          if (picked) {
            String albumArtist = media.extractMetadata(13), albumTag = media.extractMetadata(1);
            if ((performer == null || performer.trim().isEmpty()) && albumArtist != null) performer = albumArtist;
            if (albumTag != null) tagAlbum = albumTag.trim();
          }
          if (title == null || title.trim().isEmpty()) title = (picked ? displayName(uri) : uri
            .getLastPathSegment())
            .replaceFirst("\\.[^.]*$", "");
          title = title.trim();
          if (performer != null) performer = performer.trim();
          if (performer == null || performer.isEmpty()) performer = "本機音樂";
          if (demo) ext = "opus";
          else switch (mime) {
            case "audio/mpeg":
              ext = "mp3";
              break;
            case "audio/flac":
              ext = "flac";
              break;
            case "audio/mp4":
            case "audio/mp4a-latm":
              ext = "m4a";
              break;
            case "audio/aac":
              ext = "aac";
              break;
            case "audio/x-wav":
            case "audio/wav":
              ext = "wav";
              break;
            case "audio/ogg":
            case "application/ogg":
              ext = "ogg";
              break;
            case "audio/opus":
              ext = "opus";
              break;
            default:
              throw new IOException("不支援此音訊格式");
          }
        } finally {
          media.release();
        }
        String file = hash + "." + ext, path = "Audio/" + file;
        String id = demo ? sample.getString("id") : uid();
        JSONArray library = lib.db.getJSONArray("tracks");
        JSONObject paths = lib.root.getJSONObject("files");
        for (int k = 0; k < library.length(); k++) {
          JSONObject known = library.getJSONObject(k);
          if (
            path.equals(paths.optString(known.getString("id"))) ||
            (demo && sample.getString("hash").equals(known.optString("hash")))
          ) id = known.getString("id");
        }
        if (lib.live(id) == null) {
          store(temp, path, hash, file);
          String key = demo ? sample.getString("hash") : hash;
          JSONObject t = new JSONObject()
            .put("id", id)
            .put("file", file)
            .put("name", title)
            .put("title", title)
            .put("artist", performer)
            .put("seconds", seconds)
            .put("hash", key)
            .put("sourceHash", key)
            .put("videos", new JSONArray());
          lib.addTrack(t, path);
          if (picked && !tagAlbum.isEmpty()) tagAlbum(id, tagAlbum, performer);
          else if (album.isEmpty()) lib.db.getJSONArray("singles").put(id);
          imported++;
        } else duplicates++;
        if (added.add(id)) entries.put(
          new JSONObject().put("number", entries.length() + 1).put("trackId", id)
        );
      } finally {
        temp.delete();
      }
    }
    if (!album.isEmpty() && entries.length() > 0) {
      JSONArray albums = lib.db.getJSONArray("albums");
      if (demo) for (int i = 0; i < albums.length(); i++) if (
        "lml_preview".equals(albums.getJSONObject(i).optString("id"))
      ) return;
      albums.put(
        new JSONObject()
          .put("id", demo ? "lml_preview" : uid())
          .put("title", album)
          .put("artist", artist.isEmpty() ? "本機音樂" : artist)
          .put("year", 0)
          .put("entries", entries)
      );
    }
  }

  void store(File temp, String path, String hash, String file) throws Exception {
    if (!lib.docs.containsKey(path)) {
      Uri target = DocumentsContract.createDocument(
        lib.resolver,
        lib.docs.get("Audio"),
        "application/octet-stream",
        file
      );
      if (target == null) throw new IOException("無法寫入");
      try {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (
          InputStream in = new FileInputStream(temp);
          OutputStream out = lib.resolver.openOutputStream(target, "wt")
        ) {
          byte[] buf = new byte[65536];
          int n;
          while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        }
        try (InputStream in = lib.resolver.openInputStream(target)) {
          byte[] buf = new byte[65536];
          int n;
          while ((n = in.read(buf)) != -1) digest.update(buf, 0, n);
          if (!hash.equals(hex(digest.digest()))) throw new IOException("音訊驗證失敗");
        }
        lib.docs.put(path, target);
      } catch (Exception e) {
        DocumentsContract.deleteDocument(lib.resolver, target);
        throw e;
      }
    }
  }

  void accept(JSONObject request, JSONObject meta, File audio) throws Exception {
    String video = meta.getString("id");
    String title = meta.optString("title", video);
    String artist = request.optString("artist", "").trim();
    String performer = artist.isEmpty()
      ? meta.optString("artist", meta.optString("uploader", "本機音樂"))
      : artist;
    String kind = request.getString("kind");
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    try (InputStream in = new FileInputStream(audio)) {
      byte[] block = new byte[65536];
      int n;
      while ((n = in.read(block)) != -1) digest.update(block, 0, n);
    }
    String hash = hex(digest.digest());
    JSONObject song = null;
    JSONArray songs = lib.db.getJSONArray("tracks");
    for (int k = 0; k < songs.length(); k++) {
      JSONObject t = songs.getJSONObject(k);
      JSONArray videos = t.optJSONArray("videos");
      if (hash.equals(t.optString("hash"))) song = t;
      if (videos != null) for (int i = 0; i < videos.length(); i++) if (
        video.equals(videos.optString(i))
      ) song = t;
      if (song != null) break;
    }
    if (song == null) {
      String ext = audio.getName().substring(audio.getName().lastIndexOf('.') + 1);
      if (!ext.matches("opus|webm|m4a|flac|mp3|wav|ogg|aac")) throw new IOException("音訊格式無法匯入");
      String file = hash + "." + ext, path = "Audio/" + file;
      store(audio, path, hash, file);
      String key = uid();
      song = new JSONObject()
        .put("id", key)
        .put("name", title)
        .put("title", title)
        .put("artist", performer)
        .put("file", file)
        .put("hash", hash)
        .put("sourceHash", hash)
        .put("seconds", meta.optDouble("duration", 0))
        .put("videos", new JSONArray().put(video));
      lib.addTrack(song, path);
    } else if (!artist.isEmpty() && kind.equals("Singles")) song.put("artist", artist);
    String id = song.getString("id");
    if (kind.equals("Singles")) {
      append(lib.db.getJSONArray("singles"), id, false);
      return;
    }
    boolean album = kind.equals("Albums");
    JSONArray groups = lib.db.getJSONArray(album ? "albums" : "playlists");
    String target = request.optString("target", "");
    String name = request.optString("folder", "");
    if (name.isEmpty()) name = meta.optString("playlist_title", meta.optString("album", title));
    JSONObject selected = null;
    for (int i = 0; i < groups.length(); i++) {
      JSONObject g = groups.getJSONObject(i);
      if (target.isEmpty() ? name.equals(g.optString("title")) : target.equals(g.optString("id"))) {
        selected = g;
        break;
      }
    }
    if (selected == null) {
      selected = new JSONObject().put("id", uid()).put("title", name);
      if (album) selected.put("artist", performer).put("entries", new JSONArray()).put("year", 0);
      else selected.put("art", 0).put("trackIds", new JSONArray());
      groups.put(selected);
    }
    request.put("target", selected.getString("id"));
    append(selected.getJSONArray(album ? "entries" : "trackIds"), id, album);
  }

  void append(JSONArray items, String id, boolean album) throws Exception {
    for (int i = 0; i < items.length(); i++) if (
      id.equals(album ? items.getJSONObject(i).getString("trackId") : items.getString(i))
    ) return;
    if (album) items.put(new JSONObject().put("trackId", id).put("number", items.length() + 1));
    else items.put(id);
  }
}
