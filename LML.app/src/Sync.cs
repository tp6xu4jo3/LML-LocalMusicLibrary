using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Threading.Tasks;

partial class Player
{
    static string Digest(byte[] b)
    {
        using (var h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(b))
            .Replace("-", "")
            .ToLowerInvariant();
    }
    public abstract class Device : IDisposable
    {
        public Dictionary<string, long> files = new Dictionary<string, long>();
        public long space;
        public string identity;
        public abstract Device Reopen();
        public abstract byte[] Read(string key);
        public abstract void PutFile(string key, byte[] bytes);
        public abstract void Remove(string key);
        public virtual void Dispose() {}
        public void Send(string key, byte[] bytes)
        {
            if (files.ContainsKey(key))
                Remove(key);
            PutFile(key, bytes);
            if (!Read(key).SequenceEqual(bytes))
                throw new IOException("傳輸驗證失敗，請重新同步");
        }
    }
    class Usb : Device
    {
        const string dll = "LmlUsb.dll";
        [DllImport(dll)]
        static extern int Connect(out IntPtr handle, [MarshalAs(UnmanagedType.BStr)] out string info,
                                  bool probe);
        [DllImport(dll)]
        static extern int Disconnect(IntPtr handle);
        [DllImport(dll, CharSet = CharSet.Unicode, ExactSpelling = true)]
        static extern int Put(IntPtr handle, string name, byte[] bytes, int size);
        [DllImport(dll, CharSet = CharSet.Unicode, ExactSpelling = true)]
        static extern int Fetch(IntPtr handle, string name, [Out] byte[] bytes, int size);
        [DllImport(dll, CharSet = CharSet.Unicode, ExactSpelling = true)]
        static extern int Drop(IntPtr handle, string name);
        IntPtr handle;
        public override Device Reopen(){Dispose(); return new Usb();}
        public Usb(bool probe = false)
        {
            string info;
            int code = Connect(out handle, out info, probe);
            if (code != 0)
                throw new IOException(ConnectError(code));
            try
            {
                var lines = info.Split('\n');
                identity = Digest(Encoding.UTF8.GetBytes(lines[0]));
                space = long.Parse(lines[1]);
                foreach (var line in lines.Skip(2))
                {
                    var a = line.Split('\t');
                    files.Add(a[0], long.Parse(a[1]));
                }
            }
            catch
            {
                Dispose();
                throw;
            }
        }
        // The codes LmlUsb.dll returns for the reasons a user can act on.
        static string ConnectError(int code)
        {
            switch ((uint)code)
            {
                case 0x80040201: return "找不到手機。請用 USB 連接 Android 手機，解鎖後選擇「傳輸檔案」。";
                case 0x80040202: return "偵測到多台手機，請只連接一台。";
                case 0x80040203:
                    return "手機有多個內部儲存空間都含有 Music/LML，無法判斷要同步哪一個。請保留主要空間的 Music/LML，刪除其他的（例如雙開通訊軟體的空間）。";
                case 0x80040204: return "手機的 Music/LML 資料夾有衝突（同名檔案或重複的資料夾），請在手機上整理後再同步。";
                case 0x80070005: return "無法讀取手機儲存空間。請解鎖手機，USB 選擇「傳輸檔案」並允許存取。";
                default:
                    return "請只連接一台 支援 MTP 的 Android 手機，解鎖後選擇 USB「傳輸檔案」並允許存取。 (" +
                           code.ToString("X8") + ")";
            }
        }
        public override void Dispose()
        {
            if (handle != IntPtr.Zero)
                Disconnect(handle);
            handle = IntPtr.Zero;
        }
        public override byte[] Read(string key)
        {
            if (files[key] > 536870912)
                throw new IOException("單檔超過 512 MiB");
            var b = new byte[files[key]];
            Marshal.ThrowExceptionForHR(Fetch(handle, key, b, b.Length));
            return b;
        }
        public override void PutFile(string key, byte[] b)
        {
            Marshal.ThrowExceptionForHR(Put(handle, key, b, b.Length));
            files[key] = b.Length;
        }
        public override void Remove(string key)
        {
            Marshal.ThrowExceptionForHR(Drop(handle, key));
            files.Remove(key);
        }
    }
    bool syncing;
    public class Snapshot
    {
        public Library library;
        public Dictionary<string, string> files = new Dictionary<string, string>();
    }
    static string[] Versions(Device d, string prefix)
    {
        return d.files.Keys
            .Where(k => Regex.IsMatch(k, "^State/" + prefix + "-[0-9]{13}-[a-f0-9]{64}[.]json$"))
            .OrderByDescending(k => k, StringComparer.Ordinal)
            .ToArray();
    }
    static Snapshot Latest(Device d, string prefix)
    {
        foreach (var k in Versions(d, prefix))
        {
            if (d.files[k] > 16000000)
                throw new IOException("手機資料過大");
            var b = d.Read(k);
            if (!k.EndsWith(Digest(b) + ".json"))
                continue;
            var s = Json.Deserialize<Snapshot>(Encoding.UTF8.GetString(b));
            Validate(s.library);
            if (s.library.modified < 0 || s.library.modified > NowMs() + 300000)
                throw new IOException("請先校準兩台裝置的時間");
            return s;
        }
        return null;
    }

    public class Selection
    {
        public string[] tracks = {}, albums = {}, playlists = {};
    }
    static string Fingerprint(Library db)
    {
        // Reflection order can change after a GC. Hash a fixed, ordered tuple per row.
        var rows = new object[] {
            db.version,
            db.tracks.Select(t=>new object[]{t.id,t.file,t.name,t.title,t.artist,t.hash,t.sourceHash,t.legacy,t.cover,t.lyrics,t.seconds,t.videos}),
            db.albums.Select(a=>new object[]{a.id,a.title,a.artist,a.cover,a.year,a.entries.Select(e=>new object[]{e.trackId,e.number})}),
            db.singles,
            db.playlists.Select(p=>new object[]{p.id,p.title,p.art,p.coverAlbum,p.cover,p.trackIds}),
            db.artistCovers.OrderBy(x=>x.Key,StringComparer.Ordinal).Select(x=>new[]{x.Key,x.Value})
        };
        return Digest(Encoding.UTF8.GetBytes(Json.Serialize(rows)));
    }
    static Snapshot Mobile(Device d)
    {
        var pc = Latest(d, "pc");
        var edit = Latest(d, "edit");
        if (edit != null && (pc == null || edit.library.modified > pc.library.modified))
            return edit;
        if (pc == null && (Versions(d, "pc").Length + Versions(d, "edit").Length > 0))
            throw new IOException("手機索引不完整，請重新連接");
        return pc ?? new Snapshot { library = new Library() };
    }
    static byte[] Verified(Device d, string path)
    {
        if (!Regex.IsMatch(
                path,
                @"^(Audio/[a-f0-9]{64}\.(mp3|m4a|aac|flac|wav|webm|ogg|opus|alac|vorbis)|Covers/[a-f0-9]{64}\.jpg)$"))
            throw new IOException("手機檔案路徑無效");
        var bytes = d.Read(path);
        if (Path.GetFileNameWithoutExtension(path) != Digest(bytes))
            throw new IOException("檔案驗證失敗，請重試");
        return bytes;
    }
    static string TransferCover(Device d, string name, bool toPhone)
    {
        if (String.IsNullOrEmpty(name))
            return null;
        if (Path.GetFileName(name) != name || !Regex.IsMatch(name, @"^[\w.-]+\.jpg$"))
            throw new IOException("封面名稱無效");
        string path = Path.Combine(Store("Covers"), name);
        if (toPhone)
        {
            if (!File.Exists(path))
                return null;
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("不支援連結");
            byte[] bytes = File.ReadAllBytes(path);
            name = Digest(bytes) + ".jpg";
            if (!Complete(d, "Covers/" + name, bytes.Length))
                d.Send("Covers/" + name, bytes);
        }
        else if (!File.Exists(path))
        {
            var bytes = Verified(d, "Covers/" + name);
            if (bytes.Length > 16000000)
                throw new IOException("封面過大");
            WriteNew(path, bytes);
        }
        return name;
    }
    static string CopyLyrics(Device d, string value, bool toPhone)
    {
        if (!LyricRef(value)) return toPhone ? value : StoreLyric(value);
        var path = "Lyrics/" + value.Substring(7) + ".json";
        if (toPhone)
        {
            var text = ReadLyric(value);
            if (!d.files.Keys.Any(k => Regex.IsMatch(k, @"^State/installed-[1-9][0-9]+[.]txt$"))) return text;
            var bytes = Encoding.UTF8.GetBytes(text);
            if (!Complete(d, path, bytes.Length)) d.Send(path, bytes);
        }
        if (!d.files.ContainsKey(path) || d.files[path] > 16000000) throw new IOException("手機歌詞檔案無效");
        var data = d.Read(path);
        if ("sha256:" + Digest(data) != value) throw new IOException("手機歌詞驗證失敗");
        return toPhone ? value : StoreLyric(Encoding.UTF8.GetString(data));
    }
    // A file left by an interrupted transfer has the right name but not the right size.
    static bool Complete(Device d, string key, long length)
    {
        long size;
        return d.files.TryGetValue(key, out size) && size == length;
    }
    // Write beside the target and rename, so an interrupted copy never looks like a finished file.
    static void WriteNew(string path, byte[] bytes)
    {
        var stage = path + "." + NewId() + ".tmp";
        try
        {
            File.WriteAllBytes(stage, bytes);
            File.Move(stage, path);
        }
        finally
        {
            if (File.Exists(stage)) File.Delete(stage);
        }
    }
    static HashSet<string> Selected(Library lib, Selection s)
    {
        var ids = new HashSet<string>(s.tracks);
        ids.UnionWith(lib.albums.Where(a => s.albums.Contains(a.id)).SelectMany(a => a.entries.Select(e => e.trackId)));
        ids.UnionWith(lib.playlists.Where(l => s.playlists.Contains(l.id)).SelectMany(l => l.trackIds));
        return ids;
    }
    // Check missing sources and free space before the first byte is sent.
    static void Preflight(Device d, Library pc, Snapshot phone, Selection outgoing, Selection incoming)
    {
        long toPhone = 0, toPc = 0;
        var sending = Selected(pc, outgoing);
        var receiving = Selected(phone.library, incoming);
        foreach (var t in pc.tracks.Where(t => sending.Contains(t.id)))
        {
            if (phone.library.tracks.Any(x => x.id == t.id || (!String.IsNullOrEmpty(t.hash) && x.hash == t.hash)))
                continue;
            var file = Audio(t.file);
            if (!File.Exists(file))
                throw new IOException("電腦找不到音檔：" + t.title + "，請先重新整理曲庫");
            toPhone += new FileInfo(file).Length;
        }
        foreach (var t in phone.library.tracks.Where(t => receiving.Contains(t.id)))
        {
            string key;
            long size;
            if (pc.tracks.Any(x => x.id == t.id || (!String.IsNullOrEmpty(t.hash) && x.hash == t.hash)))
                continue;
            if (!phone.files.TryGetValue(t.id, out key) || !d.files.TryGetValue(key, out size))
                throw new IOException("手機找不到音檔：" + t.title + "，請重新比對");
            toPc += size;
        }
        const long margin = 64L << 20;
        if (toPhone > 0 && d.space > 0 && toPhone + margin > d.space)
            throw new IOException("手機空間不足，需要約 " + (toPhone >> 20) + " MiB");
        if (toPc > 0 && toPc + margin > new DriveInfo(Path.GetPathRoot(Path.GetFullPath(Music))).AvailableFreeSpace)
            throw new IOException("電腦空間不足，需要約 " + (toPc >> 20) + " MiB");
    }
    static string SendAudio(Device d, Track t)
    {
        var file = Audio(t.file);
        if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0 || new FileInfo(file).Length > 536870912)
            throw new IOException("音檔不支援或超過 512 MiB");
        var bytes = File.ReadAllBytes(file);
        var key = "Audio/" + Digest(bytes) + Path.GetExtension(file).ToLowerInvariant();
        if (!d.files.ContainsKey(key) || d.files[key] != bytes.Length || !d.Read(key).SequenceEqual(bytes))
            d.Send(key, bytes);
        return key;
    }
    // Returns the file name in Audio; files this sync creates are listed so a failed sync can remove them.
    static string ReceiveAudio(Device d, string key, List<string> written)
    {
        if (!key.StartsWith("Audio/"))
            throw new IOException("音檔路徑錯誤");
        var bytes = Verified(d, key);
        var name = Path.GetFileName(key);
        var path = Audio(name);
        if (File.Exists(path) && ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0 ||
                                  Digest(File.ReadAllBytes(path)) != Digest(bytes)))
            throw new IOException("檔案名稱衝突");
        if (!File.Exists(path))
        {
            WriteNew(path, bytes);
            written.Add(path);
        }
        return name;
    }
    static void Merge(Device d, Snapshot source, Snapshot target, Selection selection, bool toPhone,
                      Action<string> report, List<string> written)
    {
        var src = Json.Deserialize<Library>(Json.Serialize(source.library));
        var dest = target.library;
        var ids = Selected(src, selection);
        var albums = src.albums.Where(a => selection.albums.Contains(a.id)).ToArray();
        var lists = src.playlists.Where(l => selection.playlists.Contains(l.id)).ToArray();
        var map = new Dictionary<string, string>();
        Func<string, string> cover = n => TransferCover(d, n, toPhone);
        foreach (var t in src.tracks.Where(t => ids.Contains(t.id)))
        {
            report(t.title);
            string original = t.id;
            if (!Regex.IsMatch(original, @"^[a-zA-Z0-9_-]{1,100}$"))
                throw new IOException("歌曲識別碼錯誤");
            var existing = dest.tracks.FirstOrDefault(
                x => x.id == original || (!String.IsNullOrEmpty(t.hash) && x.hash == t.hash));
            map[original] = existing == null ? original : existing.id;
            if (existing != null && existing.id == original && existing.hash != t.hash &&
                existing.hash != null && t.hash != null)
                throw new IOException("相同識別碼對應不同音檔，請重新匯入。");
            // A song both sides know may still lack its audio on the receiving side.
            if (existing != null && toPhone)
            {
                string have;
                if ((!target.files.TryGetValue(existing.id, out have) || !d.files.ContainsKey(have)) &&
                    File.Exists(Audio(t.file)))
                    target.files[existing.id] = SendAudio(d, t);
            }
            else if (existing != null && !File.Exists(Audio(existing.file)) && source.files.ContainsKey(t.id) &&
                     d.files.ContainsKey(source.files[t.id]))
                existing.file = ReceiveAudio(d, source.files[t.id], written);
            if (existing != null && !selection.tracks.Contains(original))
            {
                if (!String.IsNullOrEmpty(t.lyrics) && (String.IsNullOrEmpty(existing.lyrics) || src.modified > dest.modified))
                    existing.lyrics = CopyLyrics(d,t.lyrics,toPhone);
                continue;
            }
            if (existing == null)
            {
                if (toPhone)
                    target.files[t.id] = SendAudio(d, t);
                else
                    t.file = ReceiveAudio(d, source.files[t.id], written);
                dest.tracks.Add(t);
                if (src.singles.Contains(original) ||
                    !albums.Any(a => a.entries.Any(e => e.trackId == original)))
                    dest.singles.Add(original);
                existing = t;
            }
            existing.title = t.title;
            existing.artist = t.artist;
            existing.lyrics = CopyLyrics(d,t.lyrics,toPhone);
            existing.cover = cover(t.cover);
            if (!String.IsNullOrEmpty(t.artist))
            {
                string artistCover;
                if (src.artistCovers.TryGetValue(t.artist, out artistCover) && !String.IsNullOrEmpty(artistCover))
                    dest.artistCovers[t.artist] = cover(artistCover);
                else if (selection.tracks.Contains(original))
                    dest.artistCovers.Remove(t.artist);
            }
        }
        foreach (var a in albums)
        {
            foreach (var entry in a.entries)
                entry.trackId = map[entry.trackId];
            a.cover = cover(a.cover);
            dest.albums.RemoveAll(x => x.id == a.id);
            dest.albums.Add(a);
        }
        foreach (var list in lists)
        {
            list.trackIds = list.trackIds.Select(id => map[id]).Distinct().ToList();
            list.cover = cover(list.cover);
            dest.playlists.RemoveAll(x => x.id == list.id);
            dest.playlists.Add(list);
        }
        Validate(dest);
    }
    static int CountTracks(Library lib, Selection s)
    {
        return Selected(lib, s).Count;
    }
    static void MatchFiles(Library pc, Snapshot mobile)
    {
        var sources = pc.tracks.Where(t=>t.videos!=null && t.hash!=null)
            .SelectMany(t=>t.videos.Where(v=>v!=null && Regex.IsMatch(v,"^[A-Za-z0-9_-]{11}$"))
                                  .Select(v=>new {video=v,track=t}))
            .GroupBy(x=>x.video).ToDictionary(g=>g.Key,g=>g.First().track);
        foreach(var t in mobile.library.tracks.Where(t=>t.videos!=null)) {
            var video=t.videos.FirstOrDefault(v=>v!=null && sources.ContainsKey(v));
            if(video!=null)t.hash=sources[video].hash;
        }
        // A song fetched again from its own source is still that song, whatever site it is from.
        var again = pc.tracks.Where(t=>t.videos!=null && t.hash!=null).GroupBy(t=>t.id).ToDictionary(g=>g.Key,g=>g.First());
        foreach(var t in mobile.library.tracks.Where(t=>t.id!=null && t.videos!=null && again.ContainsKey(t.id)))
            if(again[t.id].videos.Any(v=>v!=null && t.videos.Contains(v)))t.hash=again[t.id].hash;
        // Phone imports use a whole-file digest. Desktop imports can use a stream digest.
        var unmatched = mobile.library.tracks
                            .Where(t => t.hash != null && mobile.files.ContainsKey(t.id) &&
                                        Path.GetFileNameWithoutExtension(mobile.files[t.id]) == t.hash)
                            .ToList();
        var map = unmatched.GroupBy(t => t.hash).ToDictionary(g => g.Key, g => g.First());
        if (map.Count == 0)
            return;
        foreach (var t in pc.tracks)
        {
            var path = Audio(t.file);
            if (!File.Exists(path) || (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                continue;
            if (unmatched.Any(x => x.id == t.id || x.hash == t.hash))
                continue;
            string hash;
            using (var stream = File.OpenRead(path)) using (var h = SHA256.Create()) hash =
                BitConverter.ToString(h.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
            Track same;
            if (map.TryGetValue(hash, out same))
                same.hash = t.hash;
        }
    }
    static string FileMapDigest(Snapshot phone)
    {
        var files = phone.files.OrderBy(x => x.Key, StringComparer.Ordinal).Select(x=>new[]{x.Key,x.Value}).ToArray();
        return Digest(Encoding.UTF8.GetBytes(Json.Serialize(files)));
    }
    static bool SamePhoneState(string identity, Snapshot expected, string connected, Snapshot actual)
    {
        return !String.IsNullOrEmpty(identity) && identity == connected &&
               expected.library.modified == actual.library.modified &&
               Fingerprint(expected.library) == Fingerprint(actual.library) &&
               FileMapDigest(expected) == FileMapDigest(actual);
    }
    static string Token(Device d, Library db, Snapshot phone)
    {
        // Compare the active snapshot only. Rotating history and matching hashes are not edits.
        return String.Join(":", d.identity, Fingerprint(db), Fingerprint(phone.library), FileMapDigest(phone));
    }
    static void CheckToken(string expected, string current)
    {
        if (expected == current) return;
        var old = expected.Split(':');
        var next = current.Split(':');
        string change = old.Length != next.Length || old[0] != next[0] ? "連接的手機已變更" :
                        old[1] != next[1] ? "電腦曲庫已變更" : "手機曲庫已變更";
        throw new IOException(change + "，請重新比對");
    }
    void Exchange(Device d, Dictionary<string, string> m, Action<object> publish)
    {
        if (m["mode"] == "update")
        {
            int code =
                Json.Deserialize<Dictionary<string, int>>(File.ReadAllText("Android/version.json"))["code"];
            var key = "Updates/LML-" + code + ".apk";
            d.Send(key, File.ReadAllBytes("Android/LML.apk"));
            publish(new { syncEnd = "安裝檔已送達。請在手機開啟 Music/LML/" + key + " 完成安裝。" });
            return;
        }
        var db = ReadDb();
        var mobile = Mobile(d);
        var token = Token(d, db, mobile);
        // MatchFiles normalizes hashes and Merge mutates its input. Keep the original for rollback.
        var original = m["mode"] == "transfer" ? Json.Serialize(mobile) : null;
        MatchFiles(db, mobile);
        if (m["mode"] == "scan")
        {
            foreach (var t in mobile.library.tracks)
                if (!String.IsNullOrEmpty(t.lyrics) && !LyricRef(t.lyrics))
                    t.lyrics = "sha256:" + Digest(Encoding.UTF8.GetBytes(t.lyrics));
            publish(new { exchange = new { token, pc = db, phone = mobile.library } });
            return;
        }
        CheckToken(m["token"], token);
        var pc = new Snapshot { library = db };
        var incoming = Json.Deserialize<Selection>(m["incoming"]);
        var outgoing = Json.Deserialize<Selection>(m["outgoing"]);
        if(outgoing.tracks.Length+outgoing.albums.Length+outgoing.playlists.Length+incoming.tracks.Length+incoming.albums.Length+incoming.playlists.Length==0)
            throw new IOException("沒有可傳送的項目");
        var before = Json.Deserialize<Snapshot>(Json.Serialize(mobile));
        var initialLibrary = Fingerprint(before.library);
        var initialFiles = FileMapDigest(before);
        int total = CountTracks(pc.library, outgoing) + CountTracks(before.library, incoming), completed = 0;
        Action<string> report = title =>
        {
            publish(new { syncText = (completed + 1) + "/" + total + "　" + title,
                       percent = 100 * completed / Math.Max(1, total) });
            completed++;
        };
        Preflight(d, pc.library, before, outgoing, incoming);
        var written = new List<string>();
        var pcBefore = Fingerprint(db);
        bool phoneDone = false;
        try
        {
            Merge(d, pc, mobile, outgoing, true, report, written);
            Merge(d, before, pc, incoming, false, report, written);
            if (initialLibrary != Fingerprint(mobile.library) || initialFiles != FileMapDigest(mobile))
            {
                mobile.library.modified = Math.Max(NowMs(), before.library.modified + 1);
                // Neither side may have changed while audio was in transit.
                Publish(d, (v, current) => CheckToken(token, Token(v, ReadDb(), current)), mobile, before);
                phoneDone = true;
            }
            if (incoming.tracks.Length + incoming.albums.Length + incoming.playlists.Length > 0)
            {
                WriteDb(db);
                if(Fingerprint(ReadDb())!=Fingerprint(db))throw new IOException("電腦曲庫驗證失敗");
            }
        }
        catch (Exception e)
        {
            // Read what the PC catalog really holds: it may have committed even though a later
            // check failed. Only audio it does not reference is removed, and the phone index is
            // put back only while the PC side is unchanged.
            Library saved = null;
            try { saved = ReadDb(); } catch (Exception) {}
            bool pcChanged = saved == null || Fingerprint(saved) != pcBefore;
            if (saved != null)
            {
                var used = new HashSet<string>(saved.tracks.Select(t => Audio(t.file)), StringComparer.OrdinalIgnoreCase);
                foreach (var path in written.Where(x => !used.Contains(x)))
                    try { File.Delete(path); } catch (IOException) {} catch (UnauthorizedAccessException) {}
            }
            if (!phoneDone)
                throw;
            if (pcChanged)
                throw new IOException(e.Message + "。電腦曲庫可能已更新，未還原手機索引，請重新比對同步", e);
            try
            {
                var back = Json.Deserialize<Snapshot>(original);
                back.library.modified = Math.Max(NowMs(), mobile.library.modified + 1);
                // Restore only if the phone still holds exactly the index this sync wrote.
                Publish(d, (v, current) =>
                {
                    if (!SamePhoneState(d.identity, mobile, v.identity, current))
                        throw new IOException("連接的手機、曲庫或音檔對應已變更");
                }, back, before);
            }
            catch (Exception restore)
            {
                throw new IOException(e.Message + "。手機索引未能還原：" + restore.Message + "，請重新比對同步", e);
            }
            throw new IOException(e.Message + "。已還原手機索引，請重新同步", e);
        }
        publish(new {syncEnd=String.Format("已驗證同步。電腦 → 手機 {0} 項，手機 → 電腦 {1} 項。",outgoing.tracks.Length+outgoing.albums.Length+outgoing.playlists.Length,incoming.tracks.Length+incoming.albums.Length+incoming.playlists.Length)});
    }
    // Writes a new phone index and confirms the phone reads it back; check runs first against the
    // phone as it is now and throws to stop the write.
    void Publish(Device d, Action<Device, Snapshot> check, Snapshot mobile, Snapshot before)
    {
        using (var verify = d.Reopen())
        {
            var current = Mobile(verify);
            check(verify, current);
            var payload = Encoding.UTF8.GetBytes(Json.Serialize(mobile));
            if (payload.Length > 16000000)
                throw new IOException("手機索引過大");
            var stamp = Versions(verify, "pc")
                            .Select(k => long.Parse(k.Split('-')[1]) + 1)
                            .Concat(new[] { NowMs() })
                            .Max();
            verify.Send("State/pc-" + stamp + "-" + Digest(payload) + ".json", payload);
            using(var fresh=verify.Reopen()){
                if(!SamePhoneState(d.identity, mobile, fresh.identity, Mobile(fresh)))
                    throw new IOException("手機未重新讀到此次索引，請保持解鎖並重新比對");
                foreach(var pair in mobile.files.Where(x=>!before.files.ContainsKey(x.Key) || before.files[x.Key]!=x.Value))
                    if(!fresh.files.ContainsKey(pair.Value))throw new IOException("手機找不到已傳送音檔，請重新比對");
                foreach(var old in Versions(fresh,"pc").Skip(2))fresh.Remove(old);
            }
        }
    }
    async Task StartSync(Dictionary<string, string> m)
    {
        syncing = true;
        await gate.WaitAsync();
        try
        {
            if (m["mode"] == "transfer")
                try { await Task.Run(() => Backup(false)); }
                catch (Exception ex) { Post(new { notice = "曲庫備份失敗：" + ex.Message }); }
            await Task.Run(() =>
                           { using (var d = new Usb()) lock (dbLock) Exchange(d, m, Post); });
        }
        catch (Exception ex)
        {
            Post(new { syncEnd = ex.Message });
        }
        finally
        {
            gate.Release();
            syncing = false;
        }
        if (m["mode"] == "transfer")
            await RefreshLibrary();
    }
}
