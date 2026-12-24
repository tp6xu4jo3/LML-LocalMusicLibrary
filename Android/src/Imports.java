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
  boolean cancelled;
  final List<String> failed = new ArrayList<>();

  // Files the user picked, placed the way the import window says (options: kind, target, folder,
  // artist). One bad file is reported and the rest of the batch still goes in.
  String runFiles(List<Uri> files, JSONObject options) throws Exception {
    options.put("picked", true);
    for (int i = 0; i < files.size(); i++) {
      try {
        Downloader.hold();
      } catch (Downloader.Cancelled stop) {
        cancelled = true;
        break;
      }
      Uri uri = files.get(i);
      if (context instanceof Home) {
        final String text = "第 " + (i + 1) + "/" + files.size() + " 個檔案 · 正在匯入 " + displayName(uri);
        final int percent = 100 * i / files.size();
        Home activity = (Home) context;
        activity.runOnUiThread(() -> activity.js("downloadProgress(" + JSONObject.quote(text) + ",false,false," + percent + ")"));
      }
      try {
        run(options, Collections.singletonList(uri));
      } catch (Exception e) {
        failed.add(displayName(uri) + "（" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()) + "）");
      }
    }
    String note = (cancelled ? "已取消，已加入 " : "匯入完成，已加入 ") + imported + " 首";
    if (duplicates > 0) note += "，" + duplicates + " 首沿用音樂庫的音源";
    if (!failed.isEmpty()) note += "，" + failed.size() + " 個檔案無法匯入：" + String.join("、", failed.subList(0, Math.min(3, failed.size()))) + (failed.size() > 3 ? "…" : "");
    return note;
  }

  String displayName(Uri uri) {
    return displayName(lib.resolver, uri);
  }

  static String displayName(android.content.ContentResolver resolver, Uri uri) {
    try (android.database.Cursor c = resolver.query(uri, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
      if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
    } catch (Exception ignored) {}
    String last = uri.getLastPathSegment();
    return last == null ? "檔案" : last.replaceFirst("^.*/", "");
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
        String title, ext, mime, performer, tagAlbum = "", owner = "", trackNumber = "";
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
            String albumArtist = media.extractMetadata(13), albumTag = media.extractMetadata(1), number = media.extractMetadata(0);
            if ((performer == null || performer.trim().isEmpty()) && albumArtist != null) performer = albumArtist;
            if (albumTag != null) tagAlbum = albumTag.trim();
            if (albumArtist != null) owner = albumArtist.trim();
            if (number != null) trackNumber = number;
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
            .put("quality", quality(temp, "", 0))
            .put("hash", key)
            .put("sourceHash", key)
            .put("videos", new JSONArray());
          lib.addTrack(t, path);
          if (picked) place(options, id, tagAlbum, artist.isEmpty() && !owner.isEmpty() ? owner : performer, trackNumber);
          else if (album.isEmpty()) lib.db.getJSONArray("singles").put(id);
          imported++;
        } else {
          duplicates++;
          // Audio already in the library is shared: it still goes where the window says.
          if (picked) {
            if (!artist.isEmpty() && "Singles".equals(options.optString("kind"))) lib.live(id).put("artist", artist);
            place(options, id, tagAlbum, artist.isEmpty() && !owner.isEmpty() ? owner : performer, trackNumber);
          }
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

  // Where a picked file goes: an album named in the window (or else the file's album tag), a
  // playlist ("匯入的歌曲" when unnamed), or a single. A name typed in the window, or a playlist,
  // gathers every file of the batch into that one item.
  void place(JSONObject options, String id, String tagAlbum, String owner, String trackNumber) throws Exception {
    String kind = options.optString("kind", "Singles");
    String folder = options.optString("folder", "").trim(), target = options.optString("target", "");
    boolean album = kind.equals("Albums");
    if (album && folder.isEmpty() && target.isEmpty() && tagAlbum.isEmpty()) kind = "Singles";
    if (!album && !kind.equals("Playlists")) {
      append(lib.db.getJSONArray("singles"), id, false);
      return;
    }
    String name = !folder.isEmpty() ? folder : album ? tagAlbum : "匯入的歌曲";
    JSONArray groups = lib.db.getJSONArray(album ? "albums" : "playlists");
    JSONObject selected = null;
    for (int i = 0; i < groups.length() && selected == null; i++) {
      JSONObject g = groups.getJSONObject(i);
      if (!target.isEmpty() ? target.equals(g.optString("id"))
        : name.equals(g.optString("title")) && (!album || !folder.isEmpty() || owner.equals(g.optString("artist")))) selected = g;
    }
    if (selected == null) {
      selected = new JSONObject().put("id", uid()).put("title", name);
      if (album) selected.put("artist", owner).put("entries", new JSONArray()).put("year", 0);
      else selected.put("art", groups.length() % 6).put("trackIds", new JSONArray());
      groups.put(selected);
    }
    if (!album || !folder.isEmpty()) options.put("target", selected.getString("id"));
    if (!album) {
      append(selected.getJSONArray("trackIds"), id, false);
      return;
    }
    JSONArray entries = selected.getJSONArray("entries");
    int highest = 0, wanted = 0;
    for (int i = 0; i < entries.length(); i++) {
      JSONObject e = entries.getJSONObject(i);
      if (id.equals(e.optString("trackId"))) return;
      highest = Math.max(highest, e.optInt("number"));
    }
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("^\\s*(\\d+)").matcher(trackNumber);
    if (m.find()) try { wanted = Integer.parseInt(m.group(1)); } catch (NumberFormatException ignored) {}
    for (int i = 0; i < entries.length() && wanted > 0; i++) if (entries.getJSONObject(i).optInt("number") == wanted) wanted = 0;
    List<JSONObject> sorted = new ArrayList<>();
    for (int i = 0; i < entries.length(); i++) sorted.add(entries.getJSONObject(i));
    sorted.add(new JSONObject().put("trackId", id).put("number", wanted > 0 ? wanted : highest + 1));
    sorted.sort((x, y) -> Integer.compare(x.optInt("number"), y.optInt("number")));
    selected.put("entries", new JSONArray(sorted));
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
    // YouTube ids stay bare, as before 2.1.3; ids from other sites carry the site's name.
    String site = meta.optString("extractor_key", "Youtube");
    if (!site.isEmpty() && !site.equals("Youtube") && !site.equals("null")) video = site.toLowerCase(Locale.ROOT) + ":" + video;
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
    String link = meta.optString("webpage_url", "");
    if (!link.startsWith("https://") || link.contains("\"")) link = "";
    if (request.has("again")) {
      again(request.getString("again"), meta, audio, hash, video, link);
      return;
    }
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
      String quality = quality(audio, meta.optString("acodec", ""), meta.optDouble("abr", 0));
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
        .put("quality", quality)
        .put("videos", new JSONArray().put(video));
      if (!link.isEmpty()) song.put("link", link);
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

  // A song of the library whose file is gone gets this one and keeps all else.
  private void again(String id, JSONObject meta, File audio, String hash, String video, String link) throws Exception {
    JSONObject song = lib.live(id);
    if (song == null) throw new IOException("這首歌已不在曲庫");
    String ext = audio.getName().substring(audio.getName().lastIndexOf('.') + 1);
    if (!ext.matches("opus|webm|m4a|flac|mp3|wav|ogg|aac")) throw new IOException("音訊格式無法匯入");
    String file = hash + "." + ext, path = "Audio/" + file;
    store(audio, path, hash, file);
    song.put("file", file).put("hash", hash).put("sourceHash", hash)
      .put("quality", quality(audio, meta.optString("acodec", ""), meta.optDouble("abr", 0)));
    if (meta.optDouble("duration", 0) > 0) song.put("seconds", meta.optDouble("duration"));
    JSONArray videos = song.optJSONArray("videos");
    if (videos == null) song.put("videos", videos = new JSONArray());
    append(videos, video, false);
    if (song.optString("link").isEmpty() && !link.isEmpty()) song.put("link", link);
    lib.root.getJSONObject("files").put(id, path);
  }

  static boolean lossless(String codec) {
    codec = codec == null ? "" : codec.toLowerCase(Locale.ROOT);
    return codec.matches("flac|alac|wavpack|ape|tta|truehd|mlp|pcm_.*|audio/flac|audio/alac|audio/raw|audio/x-wav|audio/wav");
  }

  static String quality(File f, String sourceCodec, double sourceKbps) {
    try (FileInputStream in = new FileInputStream(f)) {
      return quality(in.getFD(), f.length(), sourceCodec, sourceKbps);
    } catch (Exception e) {
      return "";
    }
  }

  // "lossless/44100" or "lossy/160" (sample rate or kbps); the page turns it into a badge. A
  // download is bounded by its source: a lossy stream saved as FLAC is still only as good as it.
  static String quality(FileDescriptor fd, long size, String sourceCodec, double sourceKbps) {
    android.media.MediaExtractor ex = new android.media.MediaExtractor();
    try {
      ex.setDataSource(fd);
      for (int i = 0; i < ex.getTrackCount(); i++) {
        android.media.MediaFormat f = ex.getTrackFormat(i);
        String mime = f.getString(android.media.MediaFormat.KEY_MIME);
        if (mime == null || !mime.startsWith("audio/")) continue;
        int rate = f.containsKey(android.media.MediaFormat.KEY_SAMPLE_RATE) ? f.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE) : 0;
        double seconds = f.containsKey(android.media.MediaFormat.KEY_DURATION) ? f.getLong(android.media.MediaFormat.KEY_DURATION) / 1e6 : 0;
        double kbps = f.containsKey(android.media.MediaFormat.KEY_BIT_RATE) ? f.getInteger(android.media.MediaFormat.KEY_BIT_RATE) / 1000.0
          : seconds > 0 ? size * 8 / seconds / 1000 : 0;
        boolean lossless = lossless(mime);
        if (sourceCodec != null && !sourceCodec.matches("|none|null") && !lossless(sourceCodec)) {
          if (lossless && sourceKbps <= 0) return "";
          if (sourceKbps > 0 && (lossless || sourceKbps < kbps)) kbps = sourceKbps;
          lossless = false;
        }
        if (lossless) return rate > 0 ? "lossless/" + rate : "";
        return kbps > 0 ? "lossy/" + Math.round(kbps) : "";
      }
      return "";
    } catch (Exception e) {
      return "";
    } finally {
      ex.release();
    }
  }

  // The audio stream and the file in ffprobe's words. Null when the phone cannot read it.
  static JSONObject probe(FileDescriptor fd) throws Exception {
    JSONObject stream = null, whole = new JSONObject();
    android.media.MediaExtractor ex = new android.media.MediaExtractor();
    try {
      ex.setDataSource(fd);
      for (int i = 0; i < ex.getTrackCount() && stream == null; i++) {
        android.media.MediaFormat f = ex.getTrackFormat(i);
        String mime = String.valueOf(f.getString(android.media.MediaFormat.KEY_MIME));
        if (!mime.startsWith("audio/")) continue;
        stream = new JSONObject();
        String name = mime.substring(6);
        if (name.equals("mp4a-latm")) name = "aac";
        else if (name.equals("mpeg")) name = "mp3";
        else if (name.equals("raw")) {
          int kind = f.containsKey(android.media.MediaFormat.KEY_PCM_ENCODING) ? f.getInteger(android.media.MediaFormat.KEY_PCM_ENCODING) : 2;
          name = kind == 4 ? "pcm_f32le" : kind == 21 ? "pcm_s24le" : kind == 22 ? "pcm_s32le" : "pcm_s16le";
        }
        stream.put("codec_name", name);
        if (f.containsKey(android.media.MediaFormat.KEY_SAMPLE_RATE)) stream.put("sample_rate", f.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE));
        if (f.containsKey(android.media.MediaFormat.KEY_CHANNEL_COUNT)) stream.put("channels", f.getInteger(android.media.MediaFormat.KEY_CHANNEL_COUNT));
        if (f.containsKey(android.media.MediaFormat.KEY_BIT_RATE)) stream.put("bit_rate", f.getInteger(android.media.MediaFormat.KEY_BIT_RATE));
        if (name.equals("aac") && f.containsKey(android.media.MediaFormat.KEY_AAC_PROFILE)) {
          int profile = f.getInteger(android.media.MediaFormat.KEY_AAC_PROFILE);
          if (profile == 2) stream.put("profile", "LC");
          else if (profile == 5) stream.put("profile", "HE-AAC");
          else if (profile == 29) stream.put("profile", "HE-AACv2");
        }
        if (f.containsKey(android.media.MediaFormat.KEY_DURATION)) whole.put("duration", f.getLong(android.media.MediaFormat.KEY_DURATION) / 1e6);
      }
    } finally {
      ex.release();
    }
    if (stream == null) return null;
    android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
    try {
      r.setDataSource(fd);
      String rate = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_BITRATE);
      if (rate != null) whole.put("bit_rate", rate);
      if (android.os.Build.VERSION.SDK_INT >= 31) {
        String bits = r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_BITS_PER_SAMPLE);
        if (bits != null && lossless(stream.getString("codec_name"))) stream.put("bits_per_raw_sample", bits);
      }
    } catch (RuntimeException ignored) {
      // The stream's own values are enough.
    } finally {
      r.release();
    }
    return new JSONObject().put("streams", new JSONArray().put(stream)).put("format", whole);
  }

  void append(JSONArray items, String id, boolean album) throws Exception {
    for (int i = 0; i < items.length(); i++) if (
      id.equals(album ? items.getJSONObject(i).getString("trackId") : items.getString(i))
    ) return;
    if (album) items.put(new JSONObject().put("trackId", id).put("number", items.length() + 1));
    else items.put(id);
  }
}
