using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Globalization;
using System.Collections.Generic;
using System.Threading.Tasks;

// Daily copies of the catalogue, and going back to one. Lyrics and covers are stored by content and
// never overwritten, so library.sqlite alone brings back the ones it named.
partial class Player
{
    // The daily ones and the ones made before going back take turns; the user's own stay until the user deletes them.
    const int keepDaily = 3, keepBefore = 3;
    static string LibraryPath { get { return Path.Combine(Music, "library.sqlite"); } }
    static string BackupDir { get { return Store("Backups"); } }
    static string Stamp { get { return DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture); } }
    static FileInfo[] BackupFiles(string prefix)
    {
        return new DirectoryInfo(BackupDir).GetFiles(prefix + "*.sqlite")
            .Where(f => (f.Attributes & FileAttributes.ReparsePoint) == 0)
            .OrderByDescending(f => f.Name, StringComparer.Ordinal).ToArray();
    }
    static Library ReadCopy(string path)
    {
        using (var copy = new Catalog(path))
        {
            if (!copy.Sound())
                throw new IOException("備份檔案已損壞");
            return copy.Read();
        }
    }
    static string BackupPath(string name)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(name ?? "", @"^(library|manual|before)-\d{8}-\d{6}\.sqlite$"))
            throw new IOException("備份名稱無效");
        return Path.Combine(BackupDir, name);
    }
    static void Snap(string prefix, int keep)
    {
        string path = Path.Combine(BackupDir, prefix + "-" + Stamp + ".sqlite"), part = path + ".tmp";
        try
        {
            File.Delete(part);
            using (var now = new Catalog())
                now.CopyTo(part);
            var copy = ReadCopy(part);
            if (copy == null || copy.tracks.Count == 0)
                return;
            if (File.Exists(path))
                File.Delete(path);
            File.Move(part, path);
        }
        finally
        {
            if (File.Exists(part))
                File.Delete(part);
        }
        // Only once the new one is good do the oldest go.
        foreach (var old in BackupFiles(prefix + "-").Skip(keep))
            old.Delete();
    }
    // Same songs, lists and albums as the last copy: nothing to add.
    void Backup(bool asked)
    {
        lock (dbLock)
        {
            if (!File.Exists(LibraryPath))
                return;
            var now = ReadDb();
            if (now.tracks.Count == 0)
            {
                if (asked)
                    throw new Exception("曲庫是空的，沒有可備份的內容");
                return;
            }
            var last = asked ? BackupFiles("manual-").FirstOrDefault() : NewestBackup();
            if (last != null)
                try
                {
                    if (Fingerprint(ReadCopy(last.FullName)) == Fingerprint(now))
                    {
                        if (asked)
                            throw new Exception("曲庫和上一份手動備份相同，不需要再備份");
                        return;
                    }
                }
                catch (IOException)
                {
                    // A damaged copy is no reason to skip a good one.
                }
            if (asked)
                Snap("manual", int.MaxValue);
            else
                Snap("library", keepDaily);
        }
    }
    static FileInfo NewestBackup()
    {
        return BackupFiles("library-").Concat(BackupFiles("manual-")).OrderByDescending(f => f.Name.Substring(f.Name.IndexOf('-')), StringComparer.Ordinal).FirstOrDefault();
    }
    void DeleteBackup(string name)
    {
        string path = BackupPath(name);
        if (!name.StartsWith("manual-", StringComparison.Ordinal) || !File.Exists(path))
            throw new IOException("找不到這份手動備份");
        lock (dbLock)
            Recycle(path);
    }
    object BackupPage(string notice)
    {
        return new { backups = Backups(), gone = MissingSongs().Length, notice };
    }
    async void BackupLater()
    {
        try
        {
            string today = "library-" + DateTime.Now.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
            await Task.Delay(4000);
            if (syncing)
                return;
            await Task.Run(() =>
            {
                if (BackupFiles(today).Length == 0)
                    Backup(false);
            });
        }
        catch (Exception ex)
        {
            Post(new { notice = "曲庫備份失敗：" + ex.Message });
        }
    }
    object[] Backups()
    {
        var all = new List<object>();
        foreach (var file in BackupFiles("library-").Concat(BackupFiles("manual-")).Concat(BackupFiles("before-")).OrderByDescending(f => f.Name.Substring(f.Name.IndexOf('-'))))
        {
            var match = System.Text.RegularExpressions.Regex.Match(file.Name, @"^(library|manual|before)-(\d{8}-\d{6})\.sqlite$");
            if (!match.Success)
                continue;
            string when = DateTime.ParseExact(match.Groups[2].Value, "yyyyMMdd-HHmmss", CultureInfo.InvariantCulture)
                                  .ToString("yyyy/MM/dd HH:mm", CultureInfo.InvariantCulture);
            string kind = match.Groups[1].Value;
            try
            {
                var copy = ReadCopy(file.FullName);
                all.Add(new { file = file.Name, when, kind, songs = copy.tracks.Count, albums = copy.albums.Count, lists = copy.playlists.Count });
            }
            catch (Exception)
            {
                all.Add(new { file = file.Name, when, kind, damaged = true });
            }
        }
        return all.ToArray();
    }
    Library ReadNow()
    {
        try
        {
            return LibraryLost() ? null : ReadDb();
        }
        catch (Exception)
        {
            return null;
        }
    }
    object LookAtBackup(string name)
    {
        lock (dbLock)
        {
            var copy = ReadCopy(BackupPath(name));
            var now = ReadNow();
            int lost, later;
            Mend(copy, now, out lost, out later);
            return new { songs = copy.tracks.Count, albums = copy.albums.Count, lists = copy.playlists.Count, lost, later,
                         again = copy.tracks.Count(t => !File.Exists(Audio(t.file)) && SourceLink(t) != null),
                         was = now == null ? null : new { songs = now.tracks.Count, albums = now.albums.Count, lists = now.playlists.Count } };
        }
    }
    static void TakeFile(Track to, Track from)
    {
        to.file = from.file;
        to.hash = from.hash;
        to.sourceHash = from.sourceHash;
        to.quality = from.quality;
        to.seconds = from.seconds;
        if (IsLink(from.link))
            to.link = from.link;
    }
    // Songs added since the copy stay, as singles; songs whose file has been renamed since keep the file.
    static void Mend(Library copy, Library now, out int lost, out int later)
    {
        later = 0;
        if (now != null)
        {
            var byId = copy.tracks.ToDictionary(t => t.id);
            foreach (var t in now.tracks)
            {
                Track mine;
                if (byId.TryGetValue(t.id, out mine))
                {
                    if (mine.file != t.file && File.Exists(Audio(t.file)))
                    {
                        TakeFile(mine, t);
                    }
                }
            }
            // Deleted and downloaded again since the copy: the same song under a new id. The old one takes its file.
            var gone = copy.tracks.Where(t => !File.Exists(Audio(t.file))).ToList();
            foreach (var t in now.tracks.Where(t => !byId.ContainsKey(t.id) && File.Exists(Audio(t.file))))
            {
                var mine = gone.Find(x => x.videos != null && t.videos != null && x.videos.Intersect(t.videos).Any());
                if (mine != null)
                {
                    gone.Remove(mine);
                    TakeFile(mine, t);
                    continue;
                }
                copy.tracks.Add(t);
                copy.singles.Add(t.id);
                later++;
            }
            copy.modified = Math.Max(copy.modified, now.modified);
        }
        lost = copy.tracks.Count(t => !File.Exists(Audio(t.file)));
    }
    // The catalogue is damaged, or gone while there are copies of it.
    bool LibraryLost()
    {
        lock (dbLock)
        {
            var file = new FileInfo(LibraryPath);
            if (!file.Exists || file.Length == 0)
                return !File.Exists(Path.Combine(Music, "library.json")) && NewestBackup() != null;
            try
            {
                using (var now = new Catalog())
                {
                    if (!now.Sound())
                        return true;
                    now.Read();
                }
                return false;
            }
            catch (Exception ex)
            {
                // In use elsewhere, or from a newer LML: not damage, and said as it is.
                if (ex.Message.StartsWith("SQLite 5 ") || ex.Message.StartsWith("SQLite 6 ") || ex.Message.Contains("更新 LML"))
                    throw;
                return true;
            }
        }
    }
    // name: the copy to go back to, or null to begin a new catalogue in place of a lost one.
    void Restore(string name)
    {
        lock (dbLock)
        {
            bool gone = LibraryLost();
            if (name == null && !gone)
                throw new Exception("曲庫正常，不需要重新建立");
            var copy = name == null ? new Library() : ReadCopy(BackupPath(name));
            int lost, later;
            Mend(copy, gone ? null : ReadDb(), out lost, out later);
            foreach (var t in copy.tracks)
                if (LyricRef(t.lyrics) && !File.Exists(LyricPath(t.lyrics)))
                    t.lyrics = null;
            if (!gone)
            {
                Snap("before", keepBefore);
                WriteDb(copy);
                return;
            }
            // Build the new catalogue beside the damaged one, and change over only when it reads back.
            string part = LibraryPath + "." + NewId() + ".new";
            try
            {
                copy.modified = Math.Max(NowMs(), copy.modified + 1);
                using (var made = new Catalog(part))
                    made.Write(copy, true);
                string kept = Path.Combine(Music, "library-damaged-" + Stamp + ".sqlite");
                foreach (var tail in new[] { "-journal", "-wal", "-shm" })
                    if (File.Exists(LibraryPath + tail))
                        File.Move(LibraryPath + tail, kept + tail);
                if (File.Exists(LibraryPath))
                    File.Move(LibraryPath, kept);
                File.Move(part, LibraryPath);
            }
            finally
            {
                if (File.Exists(part))
                    File.Delete(part);
            }
        }
    }
    // ---- Songs of the catalogue whose file is gone, and fetching them again from where they came.
    static readonly System.Text.RegularExpressions.Regex tubeId = new System.Text.RegularExpressions.Regex("^[A-Za-z0-9_-]{11}$");
    static bool IsLink(string link)
    {
        Uri at;
        return link != null && link.Length < 2000 && !link.Contains("\"") && Uri.TryCreate(link, UriKind.Absolute, out at) && at.Scheme == Uri.UriSchemeHttps;
    }
    // Songs from before links were kept still have their YouTube id.
    static string SourceLink(Track t)
    {
        if (IsLink(t.link))
            return t.link;
        string id = t.videos == null ? null : t.videos.FirstOrDefault(v => v != null && tubeId.IsMatch(v));
        return id == null ? null : "https://www.youtube.com/watch?v=" + id;
    }
    // Why a song could not be fetched, until it is or LML closes.
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> refetchProblems = new System.Collections.Concurrent.ConcurrentDictionary<string, string>();
    object[] MissingSongs()
    {
        Library now;
        lock (dbLock)
            now = ReadNow();
        if (now == null)
            return new object[0];
        return now.tracks.Where(t => !File.Exists(Audio(t.file))).Select(t =>
        {
            string problem;
            refetchProblems.TryGetValue(t.id, out problem);
            return (object)new { t.id, t.title, t.artist, again = SourceLink(t) != null, problem };
        }).ToArray();
    }
    static string Plainly(string problem)
    {
        Func<string, bool> says = words => System.Text.RegularExpressions.Regex.IsMatch(problem, words, System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        if (says(@"\bprivate\b")) return "已設為私人";
        if (says("getaddrinfo|timed out|Unable to connect|Connection (?:refused|reset|aborted)|Failed to resolve")) return "網路連線失敗";
        if (says("not available in your|geo.?restrict|in your country")) return "這個地區無法播放";
        if (says("confirm your age|age.?restrict")) return "有年齡限制";
        if (says("unavailable|removed|terminated|no longer|HTTP Error 404|HTTP Error 410")) return "已下架或找不到";
        problem = System.Text.RegularExpressions.Regex.Replace(problem, @"^ERROR:\s*(?:\[[^\]]*\]\s*(?:[^\s:]+:\s*)?)?", "");
        return problem.Length > 160 ? problem.Substring(0, 160) + "…" : problem;
    }
    async Task Refetch(string[] ids)
    {
        if (busy)
            return;
        busy = true;
        try
        {
            if (!await ReadyTools())
                return;
            List<Track> songs;
            lock (dbLock)
                songs = ReadDb().tracks.Where(t => ids.Contains(t.id) && !File.Exists(Audio(t.file)) && SourceLink(t) != null).ToList();
            var results = new List<Result>();
            var errors = new DownloadErrors(false);
            int failed = 0;
            for (int i = 0; i < songs.Count && !cancelling; i++)
            {
                var song = songs[i];
                errors.Next();
                errors.position = i + 1;
                errors.total = songs.Count;
                // The kind of file it was, where that is one LML makes.
                string form = Path.GetExtension(song.file).TrimStart('.').ToLowerInvariant();
                if (form == "ogg")
                    form = "vorbis";
                else if (!new[] { "mp3", "m4a", "opus", "wav", "flac", "aac" }.Contains(form))
                    form = "best";
                Progress(errors, results.Count, "正在取得「" + song.title + "」");
                string problem = null;
                try
                {
                    await Task.Run(() => Download(SourceLink(song), form, "Singles", "", "", "", results, errors, song.id));
                }
                catch (Exception ex)
                {
                    problem = ex.Message;
                }
                string old;
                if (problem == null)
                    refetchProblems.TryRemove(song.id, out old);
                else if (!cancelling)
                {
                    refetchProblems[song.id] = Plainly(problem);
                    failed++;
                }
            }
            bool cancelled = cancelling;
            string failure = failed > 0 ? failed + " 首無法下載" : null;
            if (cancelled)
                failure = "已取消" + (failure == null ? "" : "，" + failure);
            await RefreshLibrary();
            Post(new { done = true, failure, cancelled, results, skipped = 0, total = songs.Count, position = errors.position, refetch = true, failed });
            FillQualityLater();
        }
        catch (Exception ex)
        {
            Post(new { failure = ex.Message });
        }
        finally
        {
            busy = false;
            Pause(false, false);
            cancelling = false;
        }
    }
    // ---- What a song's file is made of, read when asked.
    object AudioInfo(string id)
    {
        Track t;
        lock (dbLock)
            t = ReadDb().tracks.Single(x => x.id == id);
        var file = new FileInfo(Audio(t.file));
        var info = new Dictionary<string, object> { { "quality", t.quality }, { "seconds", t.seconds },
            { "ext", Path.GetExtension(t.file).TrimStart('.').ToUpperInvariant() }, { "size", file.Exists ? file.Length : 0 } };
        if (!file.Exists || MissingTools("ffprobe").Length != 0)
            return info;
        string text;
        using (var p = Process.Start(Tool("ffprobe", "-v quiet -protocol_whitelist file -select_streams a:0 -show_entries " +
            "stream=codec_name,codec_long_name,profile,sample_rate,bit_rate,bits_per_raw_sample,bits_per_sample,sample_fmt,channels,channel_layout" +
            ":format=format_name,format_long_name,bit_rate,duration -of json " + Q(file.FullName))))
        {
            text = p.StandardOutput.ReadToEnd();
            p.WaitForExit();
        }
        info["probe"] = Json.Deserialize<Dictionary<string, object>>(String.IsNullOrWhiteSpace(text) ? "{}" : text);
        return info;
    }
    // The song page's own background. One picture at a time, under a new name so the page sees it change.
    static string StagePicture(string image)
    {
        var dir = Directory.CreateDirectory(data + "/stage");
        string made = "";
        if (image != "")
        {
            made = Path.Combine(dir.FullName, Stamp + ".jpg");
            File.WriteAllBytes(made, Convert.FromBase64String(image));
        }
        foreach (var old in dir.GetFiles("*.jpg").Where(f => f.FullName != made))
            old.Delete();
        return made == "" ? "" : "/" + Rel(made);
    }
}
