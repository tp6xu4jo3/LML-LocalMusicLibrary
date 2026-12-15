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

  void run(JSONObject options, List<Uri> local) throws Exception {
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
        String title, ext, mime, performer;
        double seconds;
        try {
          media.setDataSource(temp.getPath());
          mime = media.extractMetadata(12);
          if (
            !"yes".equals(media.extractMetadata(16)) || "yes".equals(media.extractMetadata(17))
          ) throw new IOException("請提供音檔直連");
          seconds = Long.parseLong(media.extractMetadata(9)) / 1000.0;
          title = demo ? sample.getString("title") : media.extractMetadata(7);
          performer = artist.isEmpty() ? media.extractMetadata(2) : artist;
          if (title == null || title.isEmpty()) title = uri
            .getLastPathSegment()
            .replaceFirst("\\.[^.]*$", "");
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
        for (JSONObject known : lib.tracks.values()) if (
          path.equals(lib.root.getJSONObject("files").optString(known.getString("id"))) ||
          (demo && sample.getString("hash").equals(known.optString("hash")))
        ) id = known.getString("id");
        if (!lib.tracks.containsKey(id)) {
          if (!lib.docs.containsKey(path)) {
            Uri target = DocumentsContract.createDocument(
              lib.resolver,
              lib.docs.get("Audio"),
              "application/octet-stream",
              file
            );
            if (target == null) throw new IOException("無法寫入");
            try {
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
          lib.root.getJSONObject("files").put(id, path);
          lib.db.getJSONArray("tracks").put(t);
          lib.tracks.put(id, t);
          if (album.isEmpty()) lib.db.getJSONArray("singles").put(id);
        }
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
}
