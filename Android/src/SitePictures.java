package local.lml.player;

import android.graphics.*;
import java.io.*;
import java.net.URL;
import java.util.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

// The music sites' icons. LML's page may not load anything from the network, so the app fetches
// them for it. No cookies are sent.
final class SitePictures {

  static final class Answer {
    byte[] bytes;
    String type;
    URL from;
  }

  static Answer get(String address, int largest) throws Exception {
    URL at = new URL(address);
    for (int hop = 0; hop < 6; hop++) {
      if (!"https".equals(at.getProtocol())) throw new IOException("https only");
      HttpsURLConnection con = (HttpsURLConnection) at.openConnection();
      try {
        con.setInstanceFollowRedirects(false);
        con.setConnectTimeout(10000);
        con.setReadTimeout(15000);
        con.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
        int status = con.getResponseCode();
        String next = con.getHeaderField("Location");
        if (status >= 300 && status < 400 && next != null) {
          at = new URL(at, next);
          continue;
        }
        if (status != 200) throw new IOException("HTTP " + status);
        Answer a = new Answer();
        a.from = at;
        a.type = String.valueOf(con.getContentType()).toLowerCase(Locale.ROOT);
        try (InputStream in = con.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
          byte[] buf = new byte[16384];
          int n;
          while ((n = in.read(buf)) != -1) {
            if (out.size() + n > largest) throw new IOException("too large");
            out.write(buf, 0, n);
          }
          a.bytes = out.toByteArray();
        }
        return a;
      } finally {
        con.disconnect();
      }
    }
    throw new IOException("too many redirects");
  }

  static boolean picture(Answer a) {
    return a.type.startsWith("image/") && !a.type.contains("svg");
  }

  // ---- The sites' own icons, kept in the app's files.
  private static final Set<String> asked = Collections.synchronizedSet(new HashSet<>());

  static boolean host(String name) {
    return name != null && name.matches("[a-z0-9-]+([.][a-z0-9-]+)+") && name.length() < 200;
  }

  static File icon(File files, String host) {
    return new File(files, "icons/" + host + ".png");
  }

  static int width(File file) {
    BitmapFactory.Options o = new BitmapFactory.Options();
    o.inJustDecodeBounds = true;
    BitmapFactory.decodeFile(file.getPath(), o);
    return Math.max(0, o.outWidth);
  }

  // True when a better icon than the one here was kept. Each site is asked once.
  static boolean fetchIcon(File files, String host) {
    File file = icon(files, host);
    int have = width(file);
    if (have >= 96 || !asked.add(host)) return false;
    try {
      byte[] bytes = findIcon(host, have);
      if (bytes == null) return false;
      file.getParentFile().mkdirs();
      File part = new File(file.getPath() + ".part");
      try (FileOutputStream out = new FileOutputStream(part)) {
        out.write(bytes);
      }
      return part.renameTo(file);
    } catch (Exception e) {
      // Without a network it is asked again next time; the site's name is shown until then.
      asked.remove(host);
      return false;
    }
  }

  private static String attribute(String tag, String name) {
    Matcher m = Pattern.compile("\\b" + name + "=(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))").matcher(tag);
    if (!m.find()) return "";
    String value = m.group(1) != null ? m.group(1) : m.group(2) != null ? m.group(2) : m.group(3);
    return value.replace("&amp;", "&");
  }

  private static final class Best {
    URL at;
    int width;

    void offer(URL from, String address, String sizes) {
      Matcher size = Pattern.compile("(\\d{1,5})x").matcher(sizes);
      int wide = size.find() ? Integer.parseInt(size.group(1)) : 1;
      if (address.isEmpty() || wide <= width || wide > 512) return;
      try {
        at = new URL(from, address);
        width = wide;
      } catch (Exception ignored) {}
    }
  }

  // Round or square, each site's own picture as it made it. These two name only small ones, or one
  // on a black square, on their pages.
  private static String known(String host) {
    if (host.equals("open.spotify.com")) return "https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_Green.png";
    if (host.matches("(www[.])?streetvoice[.]com")) return "https://akstatic.streetvoice.com/asset/images/sv-icon@2x.png";
    return null;
  }

  // The largest picture a site offers: the icons its page names, and those of its installable app.
  private static String largest(String host) throws Exception {
    URL home = new URL("https://" + host + "/");
    Best best = new Best();
    best.at = new URL(home, "/favicon.ico");
    String app = "";
    Matcher links = Pattern.compile("<link[^>]+>").matcher(new String(get(home.toString(), 8000000).bytes, "UTF-8"));
    while (links.find()) {
      String link = links.group(), rel = attribute(link, "rel"), href = attribute(link, "href"), sizes = attribute(link, "sizes");
      if (rel.equals("manifest")) app = href;
      else if (rel.contains("icon") && !rel.contains("mask") && !href.contains(".svg"))
        best.offer(home, href, rel.contains("apple") && sizes.isEmpty() ? "180x" : sizes);
    }
    if (!app.isEmpty()) try {
      Answer listed = get(new URL(home, app).toString(), 1000000);
      JSONArray icons = new JSONObject(new String(listed.bytes, "UTF-8")).getJSONArray("icons");
      for (int i = 0; i < icons.length(); i++) {
        JSONObject one = icons.getJSONObject(i);
        if (!one.optString("purpose").equals("maskable") && !one.optString("src").contains(".svg"))
          best.offer(listed.from, one.optString("src"), one.optString("sizes"));
      }
    } catch (Exception ignored) {
      // The page's own icons are enough.
    }
    return best.at.toString();
  }

  // Never cut or recoloured, only made smaller as a whole.
  private static byte[] findIcon(String host, int have) throws Exception {
    String from = known(host);
    Answer a = get(from != null ? from : largest(host), 500000);
    if (a.bytes.length < 60 || !picture(a)) return null;
    BitmapFactory.Options o = new BitmapFactory.Options();
    o.inJustDecodeBounds = true;
    BitmapFactory.decodeByteArray(a.bytes, 0, a.bytes.length, o);
    if (o.outWidth <= have) return null;
    o.inJustDecodeBounds = false;
    o.inSampleSize = Math.max(1, Math.min(o.outWidth, o.outHeight) / 256);
    Bitmap picture = BitmapFactory.decodeByteArray(a.bytes, 0, a.bytes.length, o);
    if (picture == null) return null;
    float smaller = 256f / Math.max(picture.getWidth(), picture.getHeight());
    if (smaller < 1) picture = Bitmap.createScaledBitmap(
      picture, Math.round(picture.getWidth() * smaller), Math.round(picture.getHeight() * smaller), true
    );
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    picture.compress(Bitmap.CompressFormat.PNG, 100, out);
    return out.toByteArray();
  }
}
