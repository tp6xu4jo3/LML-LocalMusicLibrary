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
        public string identity;
        public Usb(bool probe = false)
        {
            string info;
            int code = Connect(out handle, out info, probe);
            if (code != 0)
                throw new IOException("請只連接一台 Samsung 手機，解鎖後選擇 USB「傳輸檔案」並允許存取。 (" +
                                      code.ToString("X8") + ")");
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
    bool syncing, probing, connected;
    string PairFile
    {
        get {
            return Path.Combine(data, "paired.txt");
        }
    }
    void WatchPhone()
    {

        var timer = new System.Windows.Forms.Timer { Interval = 4000 };
        FormClosed += (s, e) => timer.Dispose();
        timer.Tick += async (s, e) =>
        {
            if (syncing || busy || probing || !File.Exists(PairFile))
                return;
            probing = true;
            try
            {
                bool found = await Task.Run(
                    () =>
                    { using (var d = new Usb(true)) return d.identity == File.ReadAllText(PairFile); });
                if (found && !connected && !syncing && !busy)
                    Post(new { autoPhone = true });
                connected = found;
            }
            catch
            {
                connected = false;
            }
            finally
            {
                probing = false;
            }
        };
        timer.Start();
    }
    async Task StartSync(bool auto, bool automatic)
    {
        syncing = true;
        string result;
        await gate.WaitAsync();
        try
        {
            result = await Task.Run(
                () =>
                {
                    lock (dbLock) using (var dev = new Usb())
                    {
                        if (automatic &&
                            (!File.Exists(PairFile) || dev.identity != File.ReadAllText(PairFile)))
                            throw new IOException("手機未配對");
                        var msg = SyncLibrary(
                            dev,
                            (s, n) => BeginInvoke((Action)(() => Post(new { syncText = s, percent = n }))));
                        if (auto)
                            File.WriteAllText(PairFile, dev.identity);
                        else if (File.Exists(PairFile))
                            File.Delete(PairFile);
                        return msg;
                    }
                });
            connected = true;
        }
        catch (Exception ex)
        {
            result = "未完成同步。" + ex.Message;
        }
        finally
        {
            gate.Release();
            syncing = false;
        }
        Post(new { syncEnd = result });
        await RefreshLibrary();
    }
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
    static IEnumerable<string> Covers(Library lib)
    {
        return lib.artistCovers.Values.Concat(lib.albums.Select(a => a.cover))
            .Concat(lib.playlists.Select(l => l.cover))
            .Concat(lib.tracks.Select(t => t.cover))
            .Where(x => !String.IsNullOrEmpty(x))
            .Distinct();
    }
    static void ApplyShared(Library dest, Library from)
    {
        dest.playlists = from.playlists;
        dest.albums = from.albums;
        dest.artistCovers = from.artistCovers;
        dest.modified = from.modified;
        var ids = new HashSet<string>(dest.tracks.Select(t => t.id));
        foreach (var a in dest.albums)
            a.entries.RemoveAll(e => !ids.Contains(e.trackId));
        dest.albums.RemoveAll(a => a.entries.Count == 0);
        foreach (var l in dest.playlists)
        {
            l.trackIds.RemoveAll(id => !ids.Contains(id));
            if (!dest.albums.Any(a => a.id == l.coverAlbum))
                l.coverAlbum = null;
        }
        var grouped = new HashSet<string>(dest.albums.SelectMany(a => a.entries.Select(e => e.trackId)));
        foreach (var id in ids)
            if (!grouped.Contains(id) && !dest.singles.Contains(id))
                dest.singles.Add(id);
        Validate(dest);
    }
    static string BackupDir()
    {
        return CheckedDir(Directory.CreateDirectory(Path.Combine(data, "sync-backups")).FullName);
    }
    bool RestoreShared()
    {
        using (var picker = new System.Windows.Forms.OpenFileDialog())
        {
            picker.InitialDirectory = BackupDir();
            picker.RestoreDirectory = true;
            picker.Title = "選擇備份，pc 為電腦、phone 為手機，檔名時間為 UTC";
            picker.Filter = "LML 備份|*.json";
            if (picker.ShowDialog(this) != System.Windows.Forms.DialogResult.OK)
                return false;
            if (!String.Equals(Path.GetDirectoryName(picker.FileName), BackupDir(),
                               StringComparison.OrdinalIgnoreCase))
                throw new IOException("請選擇同步備份資料夾中的檔案");
            var old = Json.Deserialize<Library>(File.ReadAllText(picker.FileName));
            Validate(old);
            if (System.Windows.Forms.MessageBox.Show(
                    this,
                    "還原 " + old.playlists.Count + " 份播放清單、" + old.albums.Count +
                        " 張專輯和藝人封面？現有歌曲會保留。",
                    "還原管理資料",
                    System.Windows.Forms.MessageBoxButtons.OKCancel) != System.Windows.Forms.DialogResult.OK)
                return false;
            lock (dbLock)
            {
                var current = ReadDb();
                long stamp = current.modified;
                ApplyShared(current, old);
                current.modified = Math.Max(stamp, current.modified);
                foreach (var name in Covers(current))
                    if (!Regex.IsMatch(name, "^[a-f0-9]{64}[.]jpg$") ||
                        !File.Exists(Path.Combine(Store("Covers"), name)))
                        throw new IOException("備份缺少封面，請先連接手機同步");
                File.Copy(
                    IndexPath,
                    Path.Combine(BackupDir(), DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + "-pc.json"));
                WriteDb(current, true);
            }
            return true;
        }
    }
    string SyncLibrary(Device d, Action<string, int> progress)
    {
        progress("比對音樂庫…", 1);
        var db = ReadDb();
        var previous = Latest(d, "pc");
        var edit = Latest(d, "edit");
        long baseline = previous == null ? 0 : previous.library.modified;
        if (edit == null && Versions(d, "edit").Length > 0)
            throw new IOException("手機編輯資料損毀，請檢查備份");
        if (previous == null && Versions(d, "pc").Length > 0 && edit != null)
            throw new IOException("手機資料庫不完整，請檢查備份");
        var mobile = edit != null && edit.library.modified > baseline ? edit : previous;
        bool fromPhone = mobile != null && mobile.library.modified > db.modified;
        bool conflict = edit != null && edit.library.modified > baseline && db.modified > baseline;
        var backup = Path.Combine(BackupDir(), DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff"));
        File.Copy(IndexPath, backup + "-pc.json");
        if (mobile != null)
            File.WriteAllText(backup + "-phone.json", Json.Serialize(mobile.library));
        if (mobile != null)
        {
            foreach (string name in Covers(mobile.library))
            {
                if (!Regex.IsMatch(name, "^[a-f0-9]{64}[.]jpg$"))
                    throw new IOException("手機封面名稱錯誤");
                string key = "Covers/" + name;
                if (!File.Exists(Path.Combine(Store("Covers"), name)) && d.files.ContainsKey(key) &&
                    d.files[key] <= 16000000)
                {
                    var bytes = d.Read(key);
                    if (Digest(bytes) + ".jpg" != name)
                        throw new IOException("手機封面驗證失敗");
                    StoreCover(bytes);
                }
            }
        }
        if (fromPhone)
            ApplyShared(db, mobile.library);
        var snapshot = new Snapshot { library = Json.Deserialize<Library>(Json.Serialize(db)) };
        var pending = new Dictionary<string, string>();
        foreach (var t in db.tracks)
        {
            var path = Audio(t.file);
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("不支援連結音檔");
            var key = "Audio/" + Digest(File.ReadAllBytes(path)) + Path.GetExtension(path).ToLowerInvariant();
            snapshot.files[t.id] = key;
            if (!d.files.ContainsKey(key) || d.files[key] != new FileInfo(path).Length)
                pending[key] = path;
        }
        foreach (var name in Covers(db))
        {
            if (!Regex.IsMatch(name, "^[a-f0-9]{64}[.]jpg$"))
                throw new IOException("封面檔名錯誤");
            var path = Path.Combine(Store("Covers"), name);
            var key = "Covers/" + name;
            if (!File.Exists(path))
            {
                throw new IOException("缺少封面 " + name);
            }
            // Legacy covers can retain their old file name after a manual replacement.
            string actual = Digest(File.ReadAllBytes(path)) + ".jpg";
            if (actual != name)
            {
                key = "Covers/" + actual;
                var copy = snapshot.library;
                foreach (var a in copy.albums)
                    if (a.cover == name)
                        a.cover = actual;
                foreach (var l in copy.playlists)
                    if (l.cover == name)
                        l.cover = actual;
                foreach (var t in copy.tracks)
                    if (t.cover == name)
                        t.cover = actual;
                foreach (var artist in copy.artistCovers.Keys.ToArray())
                    if (copy.artistCovers[artist] == name)
                        copy.artistCovers[artist] = actual;
            }
            if (!d.files.ContainsKey(key) || d.files[key] != new FileInfo(path).Length)
                pending[key] = path;
        }
        bool update = false;
        if (File.Exists("Android/version.json"))
        {
            int code =
                Json.Deserialize<Dictionary<string, int>>(File.ReadAllText("Android/version.json"))["code"];
            string apk = "Updates/LML-" + code + ".apk";
            if (!d.files.Keys.Any(k => Regex.IsMatch(k, @"^State/installed-\d{1,9}\.txt$") &&
                                       int.Parse(Regex.Match(k, @"\d+").Value) >= code))
            {
                update = true;
                if (!d.files.ContainsKey(apk) ||
                    Digest(d.Read(apk)) != Digest(File.ReadAllBytes("Android/LML.apk")))
                    pending[apk] = "Android/LML.apk";
            }
        }
        if (d.space > 0 && pending.Values.Sum(p => new FileInfo(p).Length) + 2000000 > d.space)
            throw new IOException("手機空間不足");
        int i = 0;
        foreach (var item in pending)
        {
            progress("正在傳輸並驗證 " + (++i) + " / " + pending.Count, 5 + 90 * i / pending.Count);
            var bytes = File.ReadAllBytes(item.Value);
            if (!item.Key.StartsWith("Updates/") && !item.Key.Contains(Digest(bytes)))
                throw new IOException("來源檔案已變更");
            d.Send(item.Key, bytes);
        }
        progress("寫入音樂庫…", 97);
        var payload = Encoding.UTF8.GetBytes(Json.Serialize(snapshot));
        var versions = Versions(d, "pc");
        long serial =
            versions.Length == 0 ? NowMs() : Math.Max(NowMs(), long.Parse(versions[0].Split('-')[1]) + 1);
        if (previous == null || Json.Serialize(previous) != Json.Serialize(snapshot))
            d.Send("State/pc-" + serial + "-" + Digest(payload) + ".json", payload);
        if (fromPhone)
            WriteDb(db);
        foreach (var k in Versions(d, "pc").Skip(2))
            d.Remove(k);
        foreach (var k in Versions(d, "edit").Skip(2))
            d.Remove(k);
        if (previous != null)
            foreach (var k in previous.files.Values.Distinct())
                if (Regex.IsMatch(
                        k, @"^Audio/[a-f0-9]{64}\.(opus|mp3|m4a|wav|flac|ogg|webm|aac|alac|vorbis)$") &&
                    !snapshot.files.ContainsValue(k) && d.files.ContainsKey(k))
                    d.Remove(k);
        return "已同步 " + db.tracks.Count + " 首歌曲，傳輸 " +
               pending.Keys.Count(k => k.StartsWith("Audio/")) + " 首。\n" +
               (conflict ? "雙方都曾修改，已備份兩份資料。\n" : "") +
               (fromPhone ? "已採用手機的管理資料。" : "已採用電腦的管理資料。") +
               (update ? "\n手機請開啟 Music/LML/Updates 中的新版 APK 安裝。" : "");
    }
}
