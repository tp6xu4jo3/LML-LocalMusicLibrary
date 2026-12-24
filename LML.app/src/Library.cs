using System;
using System.Drawing;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

partial class Player
{
    public class Track
    {
        public string id, file, name, title, artist, hash, sourceHash, legacy = null;
        public string cover, lyrics;
        public double seconds;
        // "lossless/44100" or "lossy/160" (sample rate or kbps); the page turns it into a badge.
        public string quality;
        public List<string> videos = new List<string>();
        // The page the song was downloaded from, so that it can be fetched again.
        public string link;
    }
    public class Entry
    {
        public string trackId;
        public int number;
    }
    public class Album
    {
        public string id, title, artist, cover;
        public int year = 0;
        public List<Entry> entries = new List<Entry>();
    }
    public class Playlist
    {
        public string id, title;
        public int art;
        public string coverAlbum = null;
        public string cover = null;
        public List<string> trackIds = new List<string>();
    }
    public class Library
    {
        public int version = 1;
        public long modified = 0;
        public Dictionary<string, string> artistCovers = new Dictionary<string, string>();
        public List<Track> tracks = new List<Track>();
        public List<Album> albums = new List<Album>();
        public List<Playlist> playlists = new List<Playlist>();
        public List<string> singles = new List<string>();
    }
    static readonly object dbLock = new object();
    static string NewId()
    {
        return Guid.NewGuid().ToString("N");
    }
    static string Music
    {
        get {
            return CheckedDir(Directory.CreateDirectory("Music").FullName);
        }
    }
    static string Store(string dir)
    {
        return CheckedDir(Directory.CreateDirectory(Path.Combine(Music, dir)).FullName);
    }
    static string Audio(string file)
    {
        if (String.IsNullOrWhiteSpace(file) || Path.GetFileName(file) != file || !IsAudio(file))
            throw new Exception("音源名稱無效");
        return Path.Combine(Store("Audio"), file);
    }
    static bool IsMedia(string path)
    {
        return IsAudio(path) || ".mp4 .mkv .mov .flv .avi .ts .3gp".Split(' ').Contains(
            Path.GetExtension(path).ToLowerInvariant());
    }
    static readonly string[] losslessCodecs = { "flac", "alac", "wavpack", "ape", "tta", "truehd", "mlp" };
    static bool Lossless(string codec)
    {
        codec = (codec ?? "").ToLowerInvariant();
        return losslessCodecs.Contains(codec) || codec.StartsWith("pcm_");
    }
    // Quality of a file's first audio stream. For a download, the source's codec and bitrate
    // bound it: a lossy stream saved as FLAC or MP3 320 is still only as good as the source.
    static string Quality(string f, string sourceCodec = null, double sourceKbps = 0)
    {
        try
        {
            string text;
            using (var p = Process.Start(Tool("ffprobe", "-v quiet -protocol_whitelist file -select_streams a:0 " +
                                                             "-show_entries stream=codec_name,sample_rate,bit_rate:format=bit_rate,duration,size -of json " + Q(f))))
            {
                text = p.StandardOutput.ReadToEnd();
                p.WaitForExit();
            }
            var root = Json.Deserialize<Dictionary<string, object>>(String.IsNullOrWhiteSpace(text) ? "{}" : text);
            Func<Dictionary<string, object>, string, double> num = (o, k) => {
                object v;
                double d;
                return o != null && o.TryGetValue(k, out v) && v != null &&
                       double.TryParse(v.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out d) ? d : 0;
            };
            object raw;
            var streams = root.TryGetValue("streams", out raw) ? raw as System.Collections.IList : null;
            var stream = streams != null && streams.Count > 0 ? streams[0] as Dictionary<string, object> : null;
            var format = root.TryGetValue("format", out raw) ? raw as Dictionary<string, object> : null;
            if (stream == null)
                return null;
            object codecRaw;
            string codec = stream.TryGetValue("codec_name", out codecRaw) ? codecRaw as string : null;
            double rate = num(stream, "sample_rate"), kbps = num(stream, "bit_rate") / 1000;
            if (kbps <= 0 && num(format, "duration") > 0)
                kbps = num(format, "size") * 8 / num(format, "duration") / 1000;
            if (kbps <= 0)
                kbps = num(format, "bit_rate") / 1000;
            bool lossless = Lossless(codec);
            if (!String.IsNullOrEmpty(sourceCodec) && sourceCodec != "none" && !Lossless(sourceCodec))
            {
                // Saved losslessly from a lossy source of unknown bitrate: no badge rather than a wrong one.
                if (lossless && sourceKbps <= 0)
                    return null;
                if (sourceKbps > 0 && (lossless || sourceKbps < kbps))
                    kbps = sourceKbps;
                lossless = false;
            }
            if (lossless)
                return rate > 0 ? "lossless/" + (int)rate : null;
            return kbps > 0 ? "lossy/" + (int)Math.Round(kbps) : null;
        }
        catch
        {
            return null;
        }
    }
    // Songs from before 2.1.3, or added while FFmpeg was missing, get their quality here.
    internal bool FillQuality()
    {
        if (MissingTools("ffprobe").Length != 0)
            return false;
        List<Track> todo;
        lock (dbLock)
            todo = ReadDb().tracks.Where(t => t.quality == null && t.file != null && File.Exists(Audio(t.file))).ToList();
        if (todo.Count == 0)
            return false;
        var found = new Dictionary<string, string>();
        foreach (var t in todo)
        {
            var q = Quality(Audio(t.file));
            // An unreadable file is marked so it is not probed on every start.
            found[t.id] = q ?? "";
        }
        lock (dbLock)
        {
            var db = ReadDb();
            bool changed = false;
            foreach (var t in db.tracks)
            {
                string q;
                if (t.quality == null && found.TryGetValue(t.id, out q))
                {
                    t.quality = q;
                    changed = true;
                }
            }
            if (changed)
                WriteDb(db);
            return changed;
        }
    }
    static bool IsAudio(string path)
    {
        return ".opus .mp3 .m4a .wav .flac .ogg .webm .aac .alac .vorbis".Split(' ').Contains(
            Path.GetExtension(path).ToLowerInvariant());
    }
    static void Validate(Library db)
    {
        if (db == null || db.version != 1)
            throw new Exception("音樂庫版本不符");
        var ids = new HashSet<string>(db.tracks.Select(t => t.id));
        if (ids.Count != db.tracks.Count || db.playlists.Any(l => l.trackIds.Any(x => !ids.Contains(x))) ||
            db.albums.Any(a => a.entries.Any(e => !ids.Contains(e.trackId))) ||
            db.singles.Any(x => !ids.Contains(x)))
            throw new Exception("音樂庫的歌曲引用不完整，請檢查曲庫");
    }
    Library ReadDb()
    {
        using(var store=new Catalog()) {
            var data=store.Read();
            if(data!=null)return data;
            var legacy=Path.Combine(Music,"library.json");
            data=File.Exists(legacy)?Json.Deserialize<Library>(File.ReadAllText(legacy)):new Library();
            Validate(data);
            foreach(var t in data.tracks) {
                t.lyrics=StoreLyric(t.lyrics);
                if(LyricRef(t.lyrics))ReadLyric(t.lyrics);
            }
            store.Write(data,true);
            return data;
        }
    }
    static long NowMs()
    {
        return (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000;
    }
    static bool LyricRef(string value)
    {
        return value != null && Regex.IsMatch(value, @"^sha256:[a-f0-9]{64}$");
    }
    static string LyricPath(string key)
    {
        if (!LyricRef(key)) throw new IOException("歌詞識別碼無效");
        return Path.Combine(Store("Lyrics"), key.Substring(7) + ".json");
    }
    static string ReadLyric(string key)
    {
        var path = LyricPath(key);
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0 || new FileInfo(path).Length > 16000000)
            throw new IOException("歌詞檔案無效");
        var bytes = File.ReadAllBytes(path);
        if ("sha256:" + Digest(bytes) != key) throw new IOException("歌詞驗證失敗");
        return Encoding.UTF8.GetString(bytes);
    }
    static string StoreLyric(string value)
    {
        if (String.IsNullOrEmpty(value) || LyricRef(value)) return value;
        var data = Encoding.UTF8.GetBytes(value);
        var key = "sha256:" + Digest(data);
        var path = LyricPath(key);
        if (!File.Exists(path))
        {
            var stage = path + "." + NewId();
            File.WriteAllBytes(stage, data);
            File.Move(stage, path);
        }
        ReadLyric(key);
        return key;
    }
    // Every write moves the revision, so stale editors and phone sync both see the change.
    void WriteDb(Library db)
    {
        db.modified = Math.Max(NowMs(), db.modified + 1);
        Validate(db);
        foreach (var track in db.tracks) track.lyrics = StoreLyric(track.lyrics);
        using(var store=new Catalog()) store.Write(db,false);
    }
    static string StreamHash(string f)
    {
        using (var p = Process.Start(Tool("ffmpeg", "-v error -nostdin -protocol_whitelist file -i " + Q(f) +
                                                        " -map 0:a:0 -c copy -f hash -")))
        {
            var text = p.StandardOutput.ReadToEnd().Trim();
            p.WaitForExit();
            if (p.ExitCode != 0 || !Regex.IsMatch(text, "^SHA256=[a-fA-F0-9]{64}$"))
                throw new Exception("無法辨識音訊：" + Path.GetFileName(f));
            return text.Substring(7).ToLowerInvariant();
        }
    }
    static double Duration(string f)
    {
        using (var p = Process.Start(Tool(
                   "ffprobe",
                   "-v quiet -protocol_whitelist file -show_entries format=duration -of csv=p=0 " + Q(f))))
        {
            double sec;
            double.TryParse(p.StandardOutput.ReadToEnd(), NumberStyles.Float, CultureInfo.InvariantCulture,
                            out sec);
            return sec;
        }
    }
    volatile HashSet<string> allowed = new HashSet<string>();
    object Scan()
    {
        // Hash and probe new files without the catalog lock: FFmpeg can take a while per file.
        HashSet<string> known;
        lock (dbLock)
            known = new HashSet<string>(ReadDb().tracks.Select(t => t.file), StringComparer.OrdinalIgnoreCase);
        var present = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var found = new List<Track>();
        var missingTools = MissingTools("ffmpeg", "ffprobe");
        bool skipped = false;
        foreach (var f in Directory.GetFiles(Store("Audio")).Where(IsAudio))
        {
            if ((File.GetAttributes(f) & FileAttributes.ReparsePoint) != 0)
                continue;
            var file = Path.GetFileName(f);
            present.Add(file);
            if (known.Contains(file))
                continue;
            if (missingTools.Length != 0)
            {
                skipped = true;
                continue;
            }
            string hash;
            try
            {
                hash = StreamHash(f);
            }
            catch
            {
                continue;
            }
            var name = Path.GetFileNameWithoutExtension(file);
            found.Add(new Track { id = NewId(),        file = file, title = name,      name = name,
                                  artist = "本機音樂", hash = hash, sourceHash = hash, seconds = Duration(f),
                                  quality = Quality(f) ?? "" });
        }
        lock (dbLock)
        {
            // Read again: an import or sync may have registered some of these files meanwhile.
            var db = ReadDb();
            var listed = new HashSet<string>(db.tracks.Select(t => t.file), StringComparer.OrdinalIgnoreCase);
            bool dirty = db.tracks.Any(t=>!String.IsNullOrEmpty(t.lyrics) && !LyricRef(t.lyrics));
            foreach (var track in found)
            {
                if (listed.Contains(track.file) || !File.Exists(Audio(track.file)))
                    continue;
                var old = db.tracks.Find(t => t.hash == track.hash);
                if (old != null)
                {
                    if (!File.Exists(Audio(old.file)))
                    {
                        old.file = track.file;
                        dirty = true;
                    }
                    continue;
                }
                db.tracks.Add(track);
                db.singles.Add(track.id);
                dirty = true;
            }
            if (dirty)
                WriteDb(db);
            allowed = new HashSet<string>(
                db.tracks.Where(t => present.Contains(t.file)).Select(t => Rel(Audio(t.file))));
            return new { library = db, importTools = skipped ? missingTools : "",
                         missing =
                             db.tracks.Where(t => !present.Contains(t.file)).Select(t => t.id).ToArray() };
        }
    }
    void EditAlbum(string id, string title, string[] order)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            var album = db.albums.Single(a => a.id == id);
            if (title != null)
            {
                title = title.Trim();
                if (title.Length == 0 || title.Length > 160) throw new Exception("請確認專輯名稱");
                album.title = title;
            }
            if (order != null)
            {
                var entries = album.entries.ToDictionary(e => e.trackId);
                if (order.Length != entries.Count || !new HashSet<string>(order).SetEquals(entries.Keys))
                    throw new Exception("專輯曲目已變更，請重新整理");
                album.entries = order.Select((trackId, index) => new Entry { trackId = trackId, number = index + 1 }).ToList();
            }
            WriteDb(db);
        }
    }
    long SaveLists(string value, string uploadId = null, string image = null)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            db.playlists = Json.Deserialize<List<Playlist>>(value);
            if (!String.IsNullOrEmpty(uploadId))
            {
                var list = db.playlists.Single(l => l.id == uploadId);
                var bytes = Convert.FromBase64String(image);
                using (var stream = new MemoryStream(bytes)) using (
                    var img = System.Drawing.Image.FromStream(stream, true, true))
                {
                    if (img.Width > 1600 || img.Height > 1600)
                        throw new Exception("圖片尺寸過大");
                    list.cover = StoreCover(bytes);
                    list.coverAlbum = null;
                }
            }
            WriteDb(db);
            return db.modified;
        }
    }
    void BatchTracks(string mode, string value)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            if (mode == "delete")
            {
                RemoveSources(db, new HashSet<string>(Json.Deserialize<string[]>(value)));
                return;
            }
            if (mode != "rename")
                throw new Exception("無效操作");
            var titles = Json.Deserialize<Dictionary<string, string>>(value);
            foreach (var pair in titles)
            {
                var t = db.tracks.Single(x => x.id == pair.Key);
                if (String.IsNullOrWhiteSpace(pair.Value) || pair.Value.Length > 160)
                    throw new Exception("請確認歌曲名稱");
                t.title = t.name = pair.Value.Trim();
            }
            WriteDb(db);
        }
    }
    void EditMetadata(Library changes, string type, string key, string jpeg)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            if (changes.modified != db.modified)
                throw new Exception("曲庫已變更，請重新整理後再編輯");
            var tracks = db.tracks.ToDictionary(t => t.id);
            foreach (var update in changes.tracks)
            {
                var t = tracks[update.id];
                if (!String.IsNullOrWhiteSpace(update.title) && update.title != t.title)
                    t.title = t.name = update.title;
                t.artist = update.artist;
            }
            db.artistCovers = changes.artistCovers;
            db.albums = changes.albums;
            db.singles = changes.singles;
            var albums = new HashSet<string>(db.albums.Select(a => a.id));
            foreach (var list in db.playlists)
                if (!albums.Contains(list.coverAlbum)) list.coverAlbum = null;
            if (!String.IsNullOrEmpty(jpeg))
            {
                var bytes = Convert.FromBase64String(jpeg);
                using (var stream = new MemoryStream(bytes))
                using (var img = Image.FromStream(stream, true, true))
                    if (img.Width > 1600 || img.Height > 1600) throw new Exception("圖片尺寸過大");
                var cover = StoreCover(bytes);
                if (type == "tracks") tracks[key].cover = cover;
                else if (type == "artist") db.artistCovers[key] = cover;
                else db.albums.Single(a => a.id == key).cover = cover;
            }
            WriteDb(db);
        }
    }
    static void Detach(Library db, HashSet<string> ids)
    {
        db.tracks.RemoveAll(t => ids.Contains(t.id));
        db.singles.RemoveAll(ids.Contains);
        foreach (var a in db.albums)
            a.entries.RemoveAll(e => ids.Contains(e.trackId));
        db.albums.RemoveAll(a => a.entries.Count == 0);
        foreach (var l in db.playlists)
        {
            l.trackIds.RemoveAll(ids.Contains);
            if (!db.albums.Any(a => a.id == l.coverAlbum))
                l.coverAlbum = null;
        }
    }
    void ChangeArtist(string artist, string mode, string name, string[] expectedAlbums, string[] expectedTracks)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            var albums = db.albums.Where(a => a.artist == artist).ToList();
            var tracks = db.tracks.Where(t => t.artist == artist).ToList();
            var ids = new HashSet<string>(tracks.Select(t => t.id));
            ids.UnionWith(albums.SelectMany(a => a.entries.Select(e => e.trackId)));
            if (String.IsNullOrWhiteSpace(artist) || (albums.Count == 0 && tracks.Count == 0) ||
                !new HashSet<string>(albums.Select(a => a.id)).SetEquals(expectedAlbums) ||
                !ids.SetEquals(expectedTracks))
                throw new Exception("藝人資料已變更，請重新確認");
            if (mode == "sources" && ids.Count > 0)
            {
                RemoveSources(db, ids, artist);
                return;
            }
            if (mode == "rename")
            {
                name = name.Trim();
                if (name.Length == 0 || name.Length > 120)
                    throw new Exception("請確認藝人名稱");
                if (name == artist) return;
                // Artists are derived from names. Preserve the existing destination cover on merge.
                string cover;
                if (!db.artistCovers.ContainsKey(name) && db.artistCovers.TryGetValue(artist, out cover))
                    db.artistCovers[name] = cover;
            }
            else if (mode == "artist" || mode == "sources")
            {
                name = "";
                if (mode == "sources")
                {
                    db.albums.RemoveAll(a => a.artist == artist);
                    foreach (var list in db.playlists)
                        if (albums.Any(a => a.id == list.coverAlbum)) list.coverAlbum = null;
                }
            }
            else throw new Exception("請確認藝人操作");
            db.artistCovers.Remove(artist);
            foreach (var t in tracks) t.artist = name;
            foreach (var a in albums) a.artist = name;
            WriteDb(db);
        }
    }
    void RemoveSources(Library db, HashSet<string> ids, string artist = null)
    {

        var files = db.tracks.Where(t => ids.Contains(t.id)).ToList();
        if (files.Count != ids.Count || ids.Count == 0)
            throw new Exception("歌曲已變更，請重新整理");
        foreach (var t in files)
        {
            var path = Audio(t.file);
            if (db.tracks.Any(x => x.id != t.id &&
                                   String.Equals(x.file, t.file, StringComparison.OrdinalIgnoreCase)) ||
                (File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0))
                throw new Exception("無法刪除音源：" + t.title);
        }
        var original = Json.Serialize(db);
        if (artist != null) db.artistCovers.Remove(artist);
        Detach(db, ids);
        WriteDb(db);
        try
        {
            foreach (var t in files)
            {
                var path = Audio(t.file);
                if (!File.Exists(path))
                    continue;
                Recycle(path);
                if (File.Exists(path))
                    throw new IOException("未完成刪除");
            }
        }
        catch (Exception e)
        {
            var removed =
                new HashSet<string>(files.Where(t => !File.Exists(Audio(t.file))).Select(t => t.id));
            var restored = Json.Deserialize<Library>(original);
            if (removed.Count > 0)
                Detach(restored, removed);
            WriteDb(restored);
            throw new IOException(
                "刪除中斷，已回收 " + removed.Count + " / " + files.Count + " 份音源。" + e.Message, e);
        }
    }
    void RemoveAlbum(string id, string mode, string[] expected)
    {
        lock (dbLock)
        {
            var db = ReadDb();
            var album = db.albums.Single(a => a.id == id);
            var tracks = album.entries.Select(e => e.trackId).Distinct().ToArray();
            if (!tracks.SequenceEqual(expected))
                throw new Exception("專輯曲目已變更，請重新確認");
            if (mode == "sources")
            {
                RemoveSources(db, new HashSet<string>(tracks));
                return;
            }
            if (mode != "album")
                throw new Exception("請選擇刪除方式");
            db.albums.Remove(album);
            foreach (var tid in tracks)
            {
                if (db.albums.Any(a => a.entries.Any(e => e.trackId == tid)))
                    continue;
                if (!db.singles.Contains(tid))
                    db.singles.Add(tid);
                var t = db.tracks.Single(x => x.id == tid);
                if (String.IsNullOrEmpty(t.cover))
                    t.cover = album.cover;
            }
            foreach (var l in db.playlists)
                if (l.coverAlbum == id)
                    l.coverAlbum = null;
            WriteDb(db);
        }
    }
    void RemoveSource(string id)
    {
        lock (dbLock)
        {
            RemoveSources(ReadDb(), new HashSet<string> { id });
        }
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct FileOperation
    {
        public IntPtr hwnd;
        public uint func;
        public string from, to;
        public ushort flags;
        public bool aborted;
        public IntPtr mappings;
        public string title;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHFileOperation(ref FileOperation op);
    // Allow undo, and let Windows ask first when a file cannot go to the Recycle Bin
    // (bin disabled or full, removable or network drive) instead of deleting it silently.
    static void Recycle(string path)
    {
        var op = new FileOperation { func = 3, from = path + "\0\0",
                                     flags = 0x0040 | 0x0010 | 0x0400 | 0x4000 };
        int code = SHFileOperation(ref op);
        if (op.aborted)
            throw new IOException("已取消刪除");
        if (code != 0)
            throw new IOException("無法移至資源回收筒 (" + code + ")");
    }
    static string StoreCover(byte[] bytes)
    {
        var hash = BitConverter.ToString(System.Security.Cryptography.SHA256.Create().ComputeHash(bytes))
                       .Replace("-", "")
                       .ToLowerInvariant();
        string name = hash + ".jpg", path = Path.Combine(Store("Covers"), name);
        if (!File.Exists(path))
            WriteNew(path, bytes);
        return name;
    }
    static string ConvertAudio(string source, string fmt, out bool copied)
    {
        copied = false;
        string codec;
        using (var probe = Process.Start(Tool(
                   "ffprobe", "-v quiet -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 " +
                                  Q(source)))) codec = probe.StandardOutput.ReadToEnd().Trim();
        if (fmt == "best")
        {
            if (!IsAudio(source))
            {
                // A video file: keep its audio as it is, in the audio container that fits the codec.
                var fits = new Dictionary<string, string> { { "aac", "m4a" }, { "alac", "alac" }, { "mp3", "mp3" },
                                                            { "opus", "opus" }, { "vorbis", "vorbis" }, { "flac", "flac" } };
                fmt = fits.ContainsKey(codec) ? fits[codec] : codec.StartsWith("pcm_") ? "wav" : "m4a";
            }
            else if (codec != "opus" ||
                Path.GetExtension(source).Equals(".opus", StringComparison.OrdinalIgnoreCase))
                return source;
            else
                fmt = "opus";
        }
        var map = new Dictionary<string, string> { { "mp3", "libmp3lame -q:a 0" },
                                                   { "m4a", "aac -b:a 256k" },
                                                   { "aac", "aac -b:a 256k" },
                                                   { "alac", "alac" },
                                                   { "flac", "flac" },
                                                   { "opus", "libopus -b:a 192k" },
                                                   { "vorbis", "libvorbis -q:a 8" },
                                                   { "wav", "pcm_s16le" } };
        string ext = fmt == "alac" ? "m4a" : fmt == "vorbis" ? "ogg" : fmt;
        string output = Path.Combine(Path.GetDirectoryName(source), NewId() + "." + ext);
        bool copy = codec == fmt || (codec == "aac" && fmt == "m4a") || (codec == "alac" && fmt == "alac") ||
                    (codec == "pcm_s16le" && fmt == "wav");
        copied = copy;
        using (var p = Process.Start(Tool("ffmpeg", "-v error -nostdin -protocol_whitelist file -i " +
                                                        Q(source) + " -map 0:a:0 -c:a " +
                                                        (copy ? "copy" : map[fmt]) + " " + Q(output))))
        {
            p.WaitForExit();
            if (p.ExitCode != 0)
                throw new Exception("音訊格式轉換失敗");
        }
        return output;
    }
    class Result
    {
        public string id, collection;
        public bool reused;
    }
    bool ReuseSingle(Uri url, List<Result> results, string singleArtist = "")
    {
        var id = url.Host == "youtu.be"
                     ? url.AbsolutePath.Trim('/')
                     : Regex.Match(url.Query, @"(?:^\?|&)v=([A-Za-z0-9_-]{11})(?:&|$)").Groups[1].Value;
        if (!Regex.IsMatch(id, @"^[A-Za-z0-9_-]{11}$"))
            return false;
        lock (dbLock)
        {
            var db = ReadDb();
            var t = db.tracks.Find(x => x.videos.Contains(id) && File.Exists(Audio(x.file)));
            if (t == null)
                return false;
            bool changed = false;
            if (!db.singles.Contains(t.id))
            {
                db.singles.Add(t.id);
                changed = true;
            }
            if (!String.IsNullOrWhiteSpace(singleArtist) && t.artist != singleArtist.Trim())
            {
                t.artist = singleArtist.Trim();
                changed = true;
            }
            if (changed)
                WriteDb(db);
            results.Add(new Result { id = t.id, reused = true });
            return true;
        }
    }
    // Pause for downloads and imports: the running yt-dlp and its helpers are suspended, and the
    // next song, link or file waits at going.WaitOne() until "繼續".
    readonly System.Threading.ManualResetEvent going = new System.Threading.ManualResetEvent(true);
    readonly object pauseLock = new object();
    Process downloading;
    bool paused;
    void Pause(bool on, bool report = true)
    {
        lock (pauseLock)
        {
            if (cancelling)
                on = false;
            if (on == paused)
            {
                if (report)
                    Post(new { downloadPaused = on });
                return;
            }
            paused = on;
            if (on)
                going.Reset();
            else
                going.Set();
            if (downloading != null)
                Suspend(downloading, on);
        }
        if (report)
            Post(new { downloadPaused = on });
    }
    // The yt-dlp now running, or null; one started while paused is held at once, and one started
    // while cancelling is stopped at once.
    void Hold(Process p)
    {
        lock (pauseLock)
        {
            downloading = p;
            if (p != null && cancelling)
                Stop(p);
            else if (p != null && paused)
                Suspend(p, true);
        }
    }
    // "取消": the running yt-dlp is stopped and anything paused wakes to find the work cancelled.
    // Songs already in the library stay; the one being written finishes first.
    volatile bool cancelling;
    void Cancel()
    {
        lock (pauseLock)
        {
            if (!busy)
                return;
            cancelling = true;
            if (downloading != null)
                Stop(downloading);
            paused = false;
            going.Set();
        }
    }
    // Before each link, song or file: wait while paused, then give up if cancelled.
    void Gate()
    {
        going.WaitOne();
        if (cancelling)
            throw new OperationCanceledException("已取消");
    }
    // yt-dlp.exe's unpacked child and its helpers are ended; the outer yt-dlp.exe, let go if it was
    // paused, then exits by itself and removes what it unpacked. It is ended too if it lingers.
    static void Stop(Process root)
    {
        Tree(root, 2);
        System.Threading.Tasks.Task.Run(() => {
            try
            {
                if (!root.WaitForExit(3000))
                    root.Kill();
            }
            catch (Exception)
            {
            }
        });
    }
    [DllImport("ntdll.dll")]
    static extern int NtSuspendProcess(IntPtr process);
    [DllImport("ntdll.dll")]
    static extern int NtResumeProcess(IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint process);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool Process32FirstW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool Process32NextW(IntPtr snapshot, ref ProcessEntry entry);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct ProcessEntry
    {
        public uint size, usage, id;
        public IntPtr heap;
        public uint module, threads, parent;
        public int priority;
        public uint flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string exe;
    }
    // yt-dlp.exe unpacks itself into a second yt-dlp.exe, which runs Deno and FFmpeg: hold or
    // release that whole tree. Only LML's own tools are touched, whatever a reused id points to.
    static void Suspend(Process root, bool on)
    {
        Tree(root, on ? 0 : 1);
    }
    // mode 0 suspends, 1 resumes, 2 ends all but the root, which is resumed.
    static void Tree(Process root, int mode)
    {
        var children = new Dictionary<uint, List<uint>>();
        var names = new Dictionary<uint, string>();
        IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
        if (snapshot == IntPtr.Zero || snapshot == new IntPtr(-1))
            return;
        try
        {
            var entry = new ProcessEntry { size = (uint)Marshal.SizeOf(typeof(ProcessEntry)) };
            for (bool more = Process32FirstW(snapshot, ref entry); more; more = Process32NextW(snapshot, ref entry))
            {
                if (!children.ContainsKey(entry.parent))
                    children[entry.parent] = new List<uint>();
                children[entry.parent].Add(entry.id);
                names[entry.id] = (entry.exe ?? "").ToLowerInvariant();
            }
        }
        finally
        {
            CloseHandle(snapshot);
        }
        var tools = new HashSet<string> { "yt-dlp.exe", "deno.exe", "ffmpeg.exe", "ffprobe.exe" };
        var queue = new Queue<uint>();
        queue.Enqueue((uint)root.Id);
        while (queue.Count > 0)
        {
            uint id = queue.Dequeue();
            string name;
            if (!names.TryGetValue(id, out name) || !tools.Contains(name))
                continue;
            try
            {
                using (var p = Process.GetProcessById((int)id))
                {
                    if (mode == 0)
                        NtSuspendProcess(p.Handle);
                    else if (mode == 1 || id == (uint)root.Id)
                        NtResumeProcess(p.Handle);
                    else
                        p.Kill();
                }
            }
            catch (Exception)
            {
            }
            List<uint> below;
            if (children.TryGetValue(id, out below))
                foreach (var child in below)
                    if (child != id)
                        queue.Enqueue(child);
        }
    }
    // Files picked on this computer, placed the way the import window says, like a download.
    // Tags name the song when present; audio already in the library is shared, not copied again;
    // one bad file is reported and the rest of the batch still goes in. Returns the failures.
    List<string> ImportFiles(string[] files, string kind, string folder, string target, string albumArtist,
                             List<Result> results, Action<int, string> progress)
    {
        var failed = new List<string>();
        folder = (folder ?? "").Trim();
        target = target ?? "";
        albumArtist = (albumArtist ?? "").Trim();
        for (int i = 0; i < files.Length; i++)
        {
            string f = files[i];
            going.WaitOne();
            if (cancelling)
                break;
            progress(i, Path.GetFileName(f));
            try
            {
                if (!IsAudio(f))
                    throw new Exception("不支援此格式");
                if ((File.GetAttributes(f) & FileAttributes.ReparsePoint) != 0)
                    throw new Exception("不支援連結檔");
                string hash = StreamHash(f);
                var tags = ProbeTags(f);
                Func<string, string> tag = key => {
                    string value;
                    return tags.TryGetValue(key, out value) && !String.IsNullOrWhiteSpace(value) ? value.Trim() : null;
                };
                Func<Library, Track> find = lib => lib.tracks.Find(x => x.hash == hash || x.sourceHash == hash);
                bool known;
                lock (dbLock)
                {
                    var current = ReadDb();
                    var found = find(current);
                    known = found != null && File.Exists(Audio(found.file));
                }
                // Probing can take a while; do it without holding the catalog lock.
                double seconds = 0;
                string quality = "";
                if (!known)
                {
                    seconds = Duration(f);
                    if (seconds <= 0)
                        throw new Exception("無法讀取音檔長度");
                    quality = Quality(f) ?? "";
                }
                string tagArtist = tag("artist") ?? tag("album_artist") ?? "本機音樂";
                string artist = kind != "Playlists" && albumArtist != "" ? albumArtist : tagArtist;
                lock (dbLock)
                {
                    var db = ReadDb();
                    var t = find(db);
                    bool reuse = t != null && File.Exists(Audio(t.file));
                    if (!reuse && known)
                        throw new Exception("曲庫已變更，請重新匯入");
                    if (t == null)
                    {
                        string title = tag("title") ?? Path.GetFileNameWithoutExtension(f).Trim();
                        t = new Track { id = NewId(), title = title, name = title, artist = artist };
                        db.tracks.Add(t);
                    }
                    else if (kind == "Singles" && albumArtist != "")
                        t.artist = albumArtist;
                    string stored = null;
                    if (!reuse)
                    {
                        t.hash = hash;
                        t.sourceHash = hash;
                        t.seconds = seconds;
                        t.quality = quality;
                        t.file = Clean(t.title) + " [" + t.id.Substring(0, 8) + "]" + Path.GetExtension(f).ToLowerInvariant();
                        stored = Audio(t.file);
                        File.Copy(f, stored);
                    }
                    var result = new Result { id = t.id, reused = reuse };
                    // An album named in the window, or else the file's album tag; no album at all makes it a single.
                    string albumTitle = folder != "" ? folder : tag("album");
                    if (kind == "Albums" && (target != "" || albumTitle != null))
                    {
                        string owner = albumArtist != "" ? albumArtist : tag("album_artist") ?? tagArtist;
                        var a = db.albums.Find(x => target != "" ? x.id == target
                                                                 : x.title == albumTitle && (folder != "" || x.artist == owner));
                        if (a == null)
                        {
                            a = new Album { id = NewId(), title = albumTitle, artist = owner };
                            db.albums.Add(a);
                        }
                        result.collection = a.id;
                        if (!a.entries.Any(e => e.trackId == t.id))
                        {
                            int n;
                            var number = Regex.Match(tag("track") ?? "", @"^\s*(\d+)");
                            if (!number.Success || !int.TryParse(number.Groups[1].Value, out n) || n < 1 ||
                                a.entries.Any(e => e.number == n))
                                n = a.entries.Select(e => e.number).DefaultIfEmpty(0).Max() + 1;
                            a.entries.Add(new Entry { trackId = t.id, number = n });
                            a.entries.Sort((x, y) => x.number.CompareTo(y.number));
                        }
                        // A name typed in the window gathers every file into that one album.
                        if (folder != "")
                            target = a.id;
                    }
                    else if (kind == "Playlists")
                    {
                        string listTitle = folder != "" ? folder : "匯入的歌曲";
                        var l = db.playlists.Find(x => target != "" ? x.id == target : x.title == listTitle);
                        if (l == null)
                        {
                            l = new Playlist { id = NewId(), title = listTitle, art = db.playlists.Count % 6 };
                            db.playlists.Add(l);
                        }
                        result.collection = l.id;
                        if (!l.trackIds.Contains(t.id))
                            l.trackIds.Add(t.id);
                        target = l.id;
                    }
                    else if (!db.singles.Contains(t.id))
                        db.singles.Add(t.id);
                    try
                    {
                        WriteDb(db);
                    }
                    catch
                    {
                        if (stored != null)
                            File.Delete(stored);
                        throw;
                    }
                    results.Add(result);
                }
            }
            catch (Exception ex)
            {
                failed.Add(Path.GetFileName(f) + "（" + ex.Message + "）");
            }
        }
        return failed;
    }
    // Container and stream tags, keys lower-cased: FLAC and Ogg keep them upper-case per stream.
    static Dictionary<string, string> ProbeTags(string f)
    {
        var tags = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        using (var p = Process.Start(Tool("ffprobe", "-v quiet -protocol_whitelist file -show_entries format_tags:stream_tags -of json " + Q(f))))
        {
            string text = p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            var root = Json.Deserialize<Dictionary<string, object>>(String.IsNullOrWhiteSpace(text) ? "{}" : text);
            Action<object> take = holder => {
                var owner = holder as Dictionary<string, object>;
                object raw;
                if (owner == null || !owner.TryGetValue("tags", out raw)) return;
                var found = raw as Dictionary<string, object>;
                if (found == null) return;
                foreach (var pair in found)
                    if (!tags.ContainsKey(pair.Key) && pair.Value is string) tags[pair.Key] = (string)pair.Value;
            };
            object format, streams;
            if (root.TryGetValue("format", out format)) take(format);
            if (root.TryGetValue("streams", out streams) && streams is System.Collections.IEnumerable)
                foreach (var s in (System.Collections.IEnumerable)streams) take(s);
        }
        return tags;
    }
    Result Import(string stage, string kind, string folder, string target, string fmt, string[] info,
                  string albumArtist = "", string wanted = null)
    {
        string source = Path.GetFullPath(info[0]);
        if (!String.Equals(Path.GetDirectoryName(source), stage, StringComparison.OrdinalIgnoreCase) ||
            !File.Exists(source) || !IsMedia(source))
            throw new Exception("下載輸出路徑異常");
        string video = info[3], name = info[4], artist = info[5] == "NA" ? "本機音樂" : info[5];
        // YouTube ids stay bare, as before 2.1.3; ids from other sites carry the site's name.
        if (video != "NA" && info[6] != "NA" && info[6] != "Youtube")
            video = info[6].ToLowerInvariant() + ":" + video;
        double sourceKbps;
        double.TryParse(info[8], NumberStyles.Float, CultureInfo.InvariantCulture, out sourceKbps);
        if (kind != "Playlists" && !String.IsNullOrWhiteSpace(albumArtist))
            artist = albumArtist.Trim();
        string hash = StreamHash(source);
        string label = String.IsNullOrWhiteSpace(folder) ? info[1] : folder;
        // wanted: a song of the catalogue whose file is gone. It gets this one and keeps all else.
        Func<Library, Track> find = lib => wanted != null ? lib.tracks.Find(x => x.id == wanted) :
            lib.tracks.Find(x => x.videos.Contains(video) || x.hash == hash || x.sourceHash == hash);
        Func<Library, Track, bool> usable = (lib, x) => x != null && File.Exists(Audio(x.file));
        bool known;
        lock (dbLock)
        {
            var current = ReadDb();
            known = usable(current, find(current));
        }
        // Transcoding and probing can take minutes; do them without holding the catalog lock,
        // then read the catalog again and commit against what it holds now.
        string output = source, outputHash = hash;
        double seconds = 0;
        if (!known)
        {
            bool copied;
            output = ConvertAudio(source, fmt, out copied);
            try
            {
                if (output != source)
                    outputHash = StreamHash(output);
                seconds = Duration(output);
                // A copied stream must be the same audio, bit for bit.
                if (copied && output != source && outputHash != hash)
                    throw new Exception("音訊核對失敗");
            }
            catch
            {
                if (output != source)
                    File.Delete(output);
                throw;
            }
        }
        lock (dbLock)
        {
            var db = ReadDb();
            var t = find(db);
            bool reuse = usable(db, t);
            if (!reuse && known)
                throw new Exception("曲庫已變更，請重新下載");
            if (t == null && wanted != null)
                throw new Exception("這首歌已不在曲庫");
            if (t == null)
            {
                t = new Track { id = NewId(), title = name, name = name, artist = artist };
                db.tracks.Add(t);
            }
            if (kind == "Singles" && !String.IsNullOrWhiteSpace(albumArtist))
                t.artist = artist;
            if (video != "NA" && !t.videos.Contains(video))
                t.videos.Add(video);
            if (String.IsNullOrEmpty(t.link) && IsLink(info[9]))
                t.link = info[9];
            var result = new Result { id = t.id, reused = reuse };
            if (kind == "Albums")
            {
                var a = db.albums.Find(
                    x => target != "" ? x.id == target
                                      : x.title == label &&
                                            (String.IsNullOrWhiteSpace(albumArtist) || x.artist == artist));
                if (a == null)
                {
                    a = new Album { id = NewId(), title = label, artist = artist };
                    db.albums.Add(a);
                }
                result.collection = a.id;
                if (!a.entries.Any(e => e.trackId == t.id))
                {
                    int n;
                    if (!int.TryParse(info[2], out n) || n < 1 || a.entries.Any(e => e.number == n))
                        n = a.entries.Select(e => e.number).DefaultIfEmpty(0).Max() + 1;
                    a.entries.Add(new Entry { trackId = t.id, number = n });
                    a.entries.Sort((x, y) => x.number.CompareTo(y.number));
                }
            }
            else if (kind == "Playlists")
            {
                var l = db.playlists.Find(x => target != "" ? x.id == target : x.title == label);
                if (l == null)
                {
                    l = new Playlist { id = NewId(), title = label, art = db.playlists.Count % 6 };
                    db.playlists.Add(l);
                }
                result.collection = l.id;
                if (!l.trackIds.Contains(t.id))
                    l.trackIds.Add(t.id);
            }
            else if (wanted == null && !db.singles.Contains(t.id))
                db.singles.Add(t.id);
            if (reuse && output != source)
            {
                File.Delete(output);
                output = source;
            }
            if (!reuse)
            {
                t.sourceHash = hash;
                t.hash = outputHash;
                t.seconds = seconds;
                t.quality = Quality(output, info[7], sourceKbps) ?? "";
                t.file = Clean(t.title) + " [" + t.id.Substring(0, 8) + "]" + Path.GetExtension(output);
                File.Move(output, Audio(t.file));
            }
            try
            {
                WriteDb(db);
            }
            catch
            {
                if (!reuse)
                    File.Move(Audio(t.file), output);
                throw;
            }
            if (reuse || output != source)
                File.Delete(source);
            return result;
        }
    }
}
