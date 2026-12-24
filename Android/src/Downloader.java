package local.lml.player;

import android.net.Uri;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;
import org.json.*;

final class Downloader {

  static final String MAVEN = "https://repo.maven.apache.org/maven2/io/github/junkfood02/youtubedl-android/";
  static final String PY = "579b5fb480892b1abc2b218c2089699d52759cc8d7ba256bf876453f0365faef";
  static final String FF = "0a87ffa6cf912b0fe76c1a99b9107f543ee2f247935fae2c71f0822eb7bc5f49";
  static final String YT = "64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf";
  final Home home;
  final File root, bin, python, ffmpeg, script;
  final Library lib;
  final JSONObject request;
  int count;
  String stage = "準備元件";

  Downloader(Home home, Library lib, JSONObject request) {
    this.home = home;
    this.lib = lib;
    this.request = request;
    bin = new File(home.getApplicationInfo().nativeLibraryDir);
    root = new File(home.getNoBackupFilesDir(), "audio-0181");
    python = new File(root, "library/usr");
    ffmpeg = new File(root, "ffmpeg/usr");
    script = new File(root, "yt-dlp-20261212");
  }

  // Pause for downloads and imports: SIGSTOP holds the running Python (yt-dlp) and SIGCONT lets it
  // go on; the next song, link or file waits in hold() until "繼續".
  static volatile boolean paused, cancelled;
  static int pid;

  // "取消": SIGKILL ends the running Python and anything paused wakes to find the work cancelled.
  // Songs already in the library stay; the one being written finishes first.
  static final class Cancelled extends IOException {
    Cancelled() {
      super("已取消");
    }
  }

  static synchronized void cancel() {
    cancelled = true;
    if (pid > 0) android.os.Process.sendSignal(pid, 9);
    paused = false;
    Downloader.class.notifyAll();
  }

  static synchronized void reset() {
    cancelled = paused = false;
    Downloader.class.notifyAll();
  }

  static synchronized void pause(boolean on) {
    if (cancelled) on = false;
    if (paused == on) return;
    paused = on;
    if (pid > 0) android.os.Process.sendSignal(pid, on ? 19 : 18);
    if (!on) Downloader.class.notifyAll();
  }

  static synchronized void hold() throws InterruptedException, IOException {
    while (paused) Downloader.class.wait();
    if (cancelled) throw new Cancelled();
  }

  // The Python now running, or 0; one started while paused is held at once, and one started while
  // cancelling is ended at once.
  static synchronized void running(int id) {
    pid = id;
    if (id > 0 && cancelled) android.os.Process.sendSignal(id, 9);
    else if (id > 0 && paused) android.os.Process.sendSignal(id, 19);
  }

  void status(String text) {
    home.runOnUiThread(() -> home.js("downloadProgress(" + JSONObject.quote(text) + ")"));
  }

  void copy(InputStream in, File out, MessageDigest hash) throws Exception {
    try (OutputStream stream = new FileOutputStream(out)) {
      byte[] b = new byte[65536];
      int n;
      while ((n = in.read(b)) != -1) {
        stream.write(b, 0, n);
        if (hash != null) hash.update(b, 0, n);
      }
    }
  }

  void fetch(String url, String hash, File out) throws Exception {
    if (out.isFile()) return;
    File tmp = File.createTempFile("fetch", ".part", root);
    try {
      URLConnection c = new URL(url).openConnection();
      c.setConnectTimeout(20000);
      c.setReadTimeout(60000);
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      try (InputStream in = c.getInputStream()) {
        try (OutputStream stream = new FileOutputStream(tmp)) {
          byte[] block = new byte[65536];
          int n;
          long written = 0, mark = 0;
          while ((n = in.read(block)) != -1) {
            written += n;
            if (written > 210000000) throw new IOException("元件大小錯誤");
            digest.update(block, 0, n);
            stream.write(block, 0, n);
            if (written >= mark) {
              mark = written + 2000000;
              status("準備下載元件 · " + written / 1000000 + " MB");
            }
          }
        }
      }
      if (!Imports.hex(digest.digest()).equals(hash) || !tmp.renameTo(out)) throw new IOException(
        "元件驗證失敗"
      );
    } finally {
      tmp.delete();
    }
  }

  void unpack(String name, String tool, String sha) throws Exception {
    File folder = new File(root, name), marker = new File(folder, "ready");
    if (marker.exists()) {
      restoreLinks(folder);
      return;
    }
    status("首次準備 " + tool + "，請稍候…");
    File aar = new File(root, name + ".aar");
    fetch(MAVEN + name + "/0.18.1/" + name + "-0.18.1.aar", sha, aar);
    try (ZipFile zip = new ZipFile(aar)) {
      String abi = android.os.Build.SUPPORTED_ABIS[0];
      if (bin.getName().equals("arm")) abi = "armeabi-v7a";
      if (bin.getName().equals("arm64")) abi = "arm64-v8a";
      if (bin.getName().startsWith("x86")) abi = bin.getName();
      ZipEntry part = zip.getEntry("jni/" + abi + "/lib" + tool + ".zip.so");
      try (ZipInputStream data = new ZipInputStream(zip.getInputStream(part))) {
        ZipEntry e;
        while ((e = data.getNextEntry()) != null) {
          File dst = new File(folder, e.getName());
          if (!dst.getCanonicalPath().startsWith(folder.getCanonicalPath() + "/")) throw new IOException(
            "元件路徑無效"
          );
          if (e.isDirectory()) dst.mkdirs();
          else {
            dst.getParentFile().mkdirs();
            copy(data, dst, null);
          }
        }
      }
      restoreLinks(folder);
      marker.createNewFile();
    }
    aar.delete();
  }

  // ZipInputStream extracts Unix symlinks as plain text. Repair existing installs too.
  void restoreLinks(File folder) throws IOException {
    File dir = new File(folder, "usr/lib");
    File[] libs = dir.listFiles();
    if (libs == null) throw new IOException("找不到下載元件的程式庫");
    for (File file : libs) {
      if (!file.getName().startsWith("lib") || !file.isFile() || file.length() > 160) continue;
      String target = new String(java.nio.file.Files.readAllBytes(file.toPath()), "UTF-8");
      if (!target.matches("lib[A-Za-z0-9_+.-]+[.]so([.][0-9]+)*") || !new File(dir, target).isFile()) continue;
      File tmp = new File(dir, file.getName() + ".link");
      tmp.delete();
      java.nio.file.Files.createSymbolicLink(tmp.toPath(), new File(target).toPath());
      if (!tmp.renameTo(file)) throw new IOException("無法修復 " + file.getName());
    }
  }

  String exe(String name) {
    return new File(bin, "lib" + name + ".so").getPath();
  }

  Process start(File job, List<String> args) throws Exception {
    ProcessBuilder b = new ProcessBuilder(args).directory(job).redirectErrorStream(true);
    Map<String, String> env = b.environment();
    env.put("HOME", root.getPath());
    env.put("PATH", bin + ":" + env.get("PATH"));
    env.put("TMPDIR", home.getCacheDir().getPath());
    env.put("PYTHONHOME", python.getPath());
    env.put("SSL_CERT_FILE", python + "/etc/tls/cert.pem");
    env.put("LD_LIBRARY_PATH", python + "/lib:" + ffmpeg + "/lib");
    env.put("PYTHONUTF8", "1");
    env.put("PYTHONDONTWRITEBYTECODE", "1");
    return b.start();
  }

  File convert(File job, File input, String fmt, String codec) throws Exception {
    boolean copy = false;
    if (fmt.equals("best")) {
      String name = input.getName();
      boolean audioFile = name.matches(".*[.](opus|m4a|mp3|flac|wav|ogg|aac)");
      if ("opus".equals(codec)) {
        if (name.endsWith(".opus")) return input;
        fmt = "opus";
        copy = true;
      } else if (audioFile) return input;
      else if ("aac".equals(codec) || codec.startsWith("mp4a")) {
        fmt = "m4a";
        copy = true;
      } else if (codec.equals("mp3") || codec.equals("flac") || codec.equals("vorbis")) {
        fmt = codec;
        copy = true;
      } else fmt = "m4a";
      unpack("ffmpeg", "ffmpeg", FF);
    }
    Map<String, String> codecs = new HashMap<>();
    String[] names = { "opus", "mp3", "m4a", "wav", "flac", "aac", "alac", "vorbis" };
    String[] encoders = { "libopus", "libmp3lame", "aac", "pcm_s16le", "flac", "aac", "alac", "libvorbis" };
    for (int i = 0; i < names.length; i++) codecs.put(names[i], encoders[i]);
    if (!codecs.containsKey(fmt)) throw new IOException("不支援的格式");
    String suffix = fmt.equals("alac") ? "m4a" : fmt.equals("vorbis") ? "ogg" : fmt;
    File output = new File(job, "converted." + suffix);
    Process proc = start(
      job,
      Arrays.asList(
        exe("ffmpeg"),
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-i",
        input.getPath(),
        "-vn",
        "-c:a",
        copy ? "copy" : codecs.get(fmt),
        output.getPath()
      )
    );
    try (InputStream in = proc.getInputStream()) {
      while (in.read() != -1) {}
    }
    if (proc.waitFor() != 0) throw new IOException("無法轉換 " + fmt);
    return output;
  }

  List<String> failed = new ArrayList<>();
  int links = 1, link = 1;

  // One link per line, downloaded in turn. The request keeps the album or playlist the first
  // link made (Imports.accept sets its target), so every link of the batch goes into it.
  void run() throws Exception {
    LinkedHashSet<String> list = new LinkedHashSet<>();
    for (String s : request.getString("link").split("\\s+")) if (!s.trim().isEmpty()) list.add(s.trim());
    if (list.isEmpty()) throw new IOException("請貼上連結");
    links = Math.min(list.size(), 50);
    for (String url : list) {
      if (link > links) break;
      hold();
      try {
        one(url);
      } catch (Exception e) {
        if (cancelled) throw new Cancelled();
        failed.add((links > 1 ? "第 " + link + " 個連結：" : "") + e.getMessage());
      }
      link++;
    }
    if (!failed.isEmpty()) {
      String text = String.join("\n", failed.subList(0, Math.min(5, failed.size())));
      if (failed.size() > 5) text += "\n…另有 " + (failed.size() - 5) + " 個連結失敗";
      if (count == 0) throw new IOException(text);
      throw new IOException("已完成 " + count + " 首；" + text);
    }
  }

  // Songs whose file is gone, fetched from where they came. What failed is kept with its reason.
  int refetch(List<String> ids) throws Exception {
    List<JSONObject> songs = new ArrayList<>();
    for (String id : ids) {
      JSONObject t = lib.view.tracks.get(id);
      if (t != null && lib.song(id) == null && Backup.source(t) != null) songs.add(t);
    }
    links = songs.size();
    int bad = 0;
    for (JSONObject t : songs) {
      hold();
      String id = t.getString("id"), file = t.optString("file"), form = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
      // The kind of file it was. Opus is what the sites give, so that is taken as it comes.
      if (form.equals("ogg")) form = "vorbis";
      else if (!form.matches("mp3|m4a|wav|flac|aac")) form = "best";
      request.put("kind", "Singles").put("format", form).put("again", id);
      try {
        one(Backup.source(t));
        Backup.problems.remove(id);
      } catch (Exception e) {
        if (cancelled) throw new Cancelled();
        Backup.problems.put(id, plainly(String.valueOf(e.getMessage())));
        bad++;
      }
      link++;
    }
    return bad;
  }

  static String plainly(String problem) {
    String[][] known = {
      { "\\bprivate\\b", "已設為私人" },
      { "getaddrinfo|timed out|unable to connect|connection (?:refused|reset|aborted)|failed to resolve|unable to resolve", "網路連線失敗" },
      { "not available in your|geo.?restrict|in your country", "這個地區無法播放" },
      { "confirm your age|age.?restrict", "有年齡限制" },
      { "unavailable|removed|terminated|no longer|http error 404|http error 410", "已下架或找不到" },
    };
    String low = problem.toLowerCase(Locale.ROOT);
    for (String[] k : known) if (java.util.regex.Pattern.compile(k[0]).matcher(low).find()) return k[1];
    problem = problem.replaceFirst("^(yt-dlp \\(-?\\d+\\) )?ERROR:\\s*(\\[[^\\]]*\\]\\s*([^\\s:]+:\\s*)?)?", "");
    return problem.length() > 160 ? problem.substring(0, 160) + "…" : problem;
  }

  // Which song of those asked for.
  String nth(int start) {
    return request.has("again") ? "第 " + link + "/" + links + " 首" : prefix() + "第 " + (count - start + 1) + " 首";
  }

  String prefix() {
    return links > 1 ? "第 " + link + "/" + links + " 個連結 · " : "";
  }

  void one(String url) throws Exception {
    String format = request.getString("format");
    Uri uri = Uri.parse(url);
    if (!"https".equals(uri.getScheme()) || uri.getHost() == null || url.contains("\""))
      throw new IOException("請貼上 https:// 開頭的連結");
    int start = count;
    root.mkdirs();
    unpack("library", "python", PY);
    if (!format.equals("best")) unpack("ffmpeg", "ffmpeg", FF);
    stage = "準備 yt-dlp";
    status("正在準備 yt-dlp…");
    fetch("https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp", YT, script);
    File job = new File(home.getCacheDir(), Imports.uid());
    if (!job.mkdir()) throw new IOException("無法建立下載資料夾");
    try {
      List<String> args = new ArrayList<>(
        Arrays.asList(
          exe("python"),
          script.getPath(),
          "--ignore-config",
          "--no-simulate",
          "--no-warnings",
          "--progress",
          "--progress-delta", "0.4",
          "--progress-template", "download:LML_PROGRESS%(progress._percent_str)s",
          "--newline",
          "--no-abort-on-error",
          "--js-runtimes",
          "quickjs:" + exe("qjs"),
          "--max-filesize",
          "512M",
          "-f",
          "bestaudio/best",
          "-o",
          "%(id)s.%(ext)s",
          "--print",
          "after_move:LML%(.{filepath,title,artist,uploader,playlist_title,album,id,duration,acodec,abr,extractor_key,webpage_url})j"
        )
      );
      if ("Singles".equals(request.getString("kind"))) Collections.addAll(
        args,
        "--no-playlist",
        "--playlist-items",
        "1"
      );
      else args.add("--yes-playlist");
      Collections.addAll(args, "--", url);
      stage = "取得音訊";
      status("正在取得音訊資訊…");
      // The shell prints its own id, then becomes Python under that id, so pause can signal it.
      List<String> wrapped = new ArrayList<>(Arrays.asList("/system/bin/sh", "-c", "echo LMLPID$$; exec \"$@\"", "sh"));
      wrapped.addAll(args);
      Process p = start(job, wrapped);
      String error = "", detail = "";
      try (BufferedReader reader = new BufferedReader(new InputStreamReader(p.getInputStream(), "UTF-8"))) {
        String line;
        while ((line = reader.readLine()) != null) {
          if (line.startsWith("LMLPID")) {
            try { running(Integer.parseInt(line.substring(6).trim())); } catch (NumberFormatException ignored) {}
            continue;
          }
          if (line.startsWith("LML_PROGRESS")) {
            String value = line.substring("LML_PROGRESS".length()).replace("%", "").trim();
            if (value.matches("[0-9]+([.][0-9]+)?")) {
              String note = nth(start) + " · " + value + "%";
              home.runOnUiThread(() -> home.js("downloadProgress(" + JSONObject.quote(note) + ",false,false," + Double.parseDouble(value) + ")"));
            }
            continue;
          }
          if (!line.startsWith("LML{")) {
            if (!line.trim().isEmpty()) detail = line.substring(0, Math.min(260, line.length()));
            if (line.startsWith("ERROR:")) error = detail;
            continue;
          }
          JSONObject meta = new JSONObject(line.substring(3));
          File input = new File(job, new File(meta.getString("filepath")).getName());
          if (!input.isFile()) throw new IOException("找不到音檔");
          hold();
          status(nth(start) + " · " + meta.optString("title"));
          stage = "轉換音訊";
          File media = convert(job, input, format, meta.optString("acodec", ""));
          stage = "寫入曲庫";
          status((request.has("again") ? nth(start) + " · " : prefix()) + "正在寫入曲庫 · " + meta.optString("title"));
          new Imports(home, lib).accept(request, meta, media);
          lib.save();
          count++;
          stage = "取得音訊";
          input.delete();
          media.delete();
        }
        int code = p.waitFor();
        if (count == start) throw new IOException("yt-dlp (" + code + ") " +
          (!error.isEmpty() ? error : detail.isEmpty() ? "請確認連結與歌曲是否公開" : detail));
        if (code != 0) throw new IOException("已完成 " + (count - start) + " 首，部分歌曲無法下載");
      } finally {
        running(0);
        p.destroy();
      }
    } finally {
      File[] files = job.listFiles();
      if (files != null) for (File f : files) f.delete();
      job.delete();
    }
  }
}
