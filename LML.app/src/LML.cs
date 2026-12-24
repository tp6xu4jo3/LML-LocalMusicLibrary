using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Boot
{
    [DllImport("kernel32.dll")]
    static extern bool SetDllDirectory(string path);
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    internal static void EnableDpi()
    {
        try
        {
            if (SetProcessDpiAwarenessContext(new IntPtr(-4)))
                return;
        }
        catch (EntryPointNotFoundException)
        {
        }
        SetProcessDPIAware();
    }
    [STAThread]
    static void Main()
    {
        Directory.SetCurrentDirectory(AppDomain.CurrentDomain.BaseDirectory);
        SetDllDirectory(Path.GetFullPath("LML.app"));
        AppDomain.CurrentDomain.AssemblyResolve += (s, e) =>
        {
            var f = "LML.app/" + new System.Reflection.AssemblyName(e.Name).Name + ".dll";
            return File.Exists(f) ? System.Reflection.Assembly.LoadFrom(Path.GetFullPath(f)) : null;
        };
        EnableDpi();
        Application.EnableVisualStyles();
        using (var mutex = new System.Threading.Mutex(false, "Local\\LML_Desktop_01"))
        {
            if (!mutex.WaitOne(0))
            {
                // A second start of the same program does nothing; of the other version it says why.
                if (System.Diagnostics.Process.GetProcessesByName(System.Diagnostics.Process.GetCurrentProcess().ProcessName).Length < 2)
                    MessageBox.Show("另一個版本的 LML 正在執行，請先關閉。兩個版本共用同一份曲庫，不能同時開啟。", "LML");
                return;
            }
            Application.Run(new Player());
        }
    }
}
partial class Player : Form
{
    WebView2 view = new WebView2();
    CoreWebView2 web;
    const string url = "https://lml.local/LML.app/ui/index.html";
    bool busy;
    // Files picked in the import window, kept until "開始匯入".
    string[] pickedFiles;
    static string tools = Path.GetFullPath("LML.app/tools");
    static string data = Path.GetFullPath("LML.app/data");
    static JavaScriptSerializer Json
    {
        get {
            return new JavaScriptSerializer { MaxJsonLength = 16000000 };
        }
    }
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")]
    static extern IntPtr SendMessage(IntPtr h, int msg, int w, int l);
    [DllImport("user32.dll")]
    static extern IntPtr MonitorFromPoint(Point point, uint flags);
    [DllImport("shcore.dll")]
    static extern int GetDpiForMonitor(IntPtr monitor, int kind, out uint x, out uint y);
    [StructLayout(LayoutKind.Sequential)]
    struct Limits
    {
        public Point reserved, maxSize, maxPosition, minTrack, maxTrack;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct DpiRect
    {
        public int left, top, right, bottom;
    }
    static double ScaleAt(Rectangle area)
    {
        uint x, y;
        try
        {
            if (GetDpiForMonitor(MonitorFromPoint(new Point(area.Left + 1, area.Top + 1), 2), 0, out x,
                                 out y) == 0)
                return x / 96d;
        }
        catch (EntryPointNotFoundException)
        {
        }
        catch (DllNotFoundException)
        {
        }
        return 1;
    }
    internal static Rectangle Centered(Rectangle area)
    {
        double z = ScaleAt(area);
        int w = Math.Min((int)(1320 * z), area.Width), h = Math.Min((int)(920 * z), area.Height);
        return new Rectangle(area.X + (area.Width - w) / 2, area.Y + (area.Height - h) / 2, w, h);
    }
    internal void ToggleMax()
    {
        if (mini)
            return;
        WindowState =
            WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    }
    bool mini, wasMaximized;
    Rectangle savedBounds;
    class MiniPosition
    {
        public string screen { get; set; }
        public double x { get; set; }
        public double y { get; set; }
    }
    MiniPosition lastMini;
    string MiniPath
    {
        get {
            return Path.Combine(data, "mini-position.json");
        }
    }
    void RememberMini()
    {
        if (!mini || WindowState != FormWindowState.Normal)
            return;
        var screen = Screen.FromHandle(Handle);
        var area = screen.WorkingArea;
        lastMini = new MiniPosition {
            screen = screen.DeviceName,
            x = Math.Min(1, Math.Max(0, (Left - area.Left) / (double)Math.Max(1, area.Width - Width))),
            y = Math.Min(1, Math.Max(0, (Top - area.Top) / (double)Math.Max(1, area.Height - Height)))
        };
        try
        {
            File.WriteAllText(MiniPath, Json.Serialize(lastMini));
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }
    Rectangle MiniBounds(Rectangle area, Rectangle before)
    {
        var p = lastMini;
        var screen = p == null ? null : Screen.AllScreens.FirstOrDefault(s => s.DeviceName == p.screen);
        if (screen != null)
            area = screen.WorkingArea;
        var size = MiniSize(area);
        int x = before.Left + (before.Width - size.Width) / 2, y = before.Top + (before.Height - size.Height) / 2;
        if (screen != null && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
        {
            x = area.Left + (int)Math.Round(p.x * (area.Width - size.Width));
            y = area.Top + (int)Math.Round(p.y * (area.Height - size.Height));
        }
        return new Rectangle(Math.Max(area.Left, Math.Min(area.Right - size.Width, x)),
                             Math.Max(area.Top, Math.Min(area.Bottom - size.Height, y)), size.Width, size.Height);
    }
    // A strip: the song, its bar, and the moving lines behind them.
    static Size MiniSize(Rectangle area)
    {
        int wide = Math.Min(area.Width, (int)Math.Round(Math.Sqrt(800 * 550 / 4d) * ScaleAt(area)));
        return new Size(wide, (int)Math.Round(wide / 3d));
    }
    void RoundMini()
    {
        int w = ClientSize.Width, h = ClientSize.Height, d = Math.Max(2, w / 7);
        if (w < d || h < d)
            return;
        using (var path = new System.Drawing.Drawing2D.GraphicsPath())
        {
            path.AddArc(0, 0, d, d, 180, 90);
            path.AddArc(w - d, 0, d, d, 270, 90);
            path.AddArc(w - d, h - d, d, d, 0, 90);
            path.AddArc(0, h - d, d, d, 90, 90);
            path.CloseFigure();
            var old = Region;
            Region = new Region(path);
            if (old != null)
                old.Dispose();
        }
    }
    void ToggleMini()
    {
        var area = Screen.FromHandle(Handle).WorkingArea;
        if (!mini)
        {
            var before = Bounds;
            wasMaximized = WindowState == FormWindowState.Maximized;
            if (wasMaximized)
                WindowState = FormWindowState.Normal;
            savedBounds = Bounds;
            mini = true;
            // The tab keeps playing out of sight, at the size it had.
            if (music != null)
                music.Visible = false;
            Padding = Padding.Empty;
            Bounds = MiniBounds(area, before);
            RoundMini();
            TopMost = true;
        }
        else
        {
            RememberMini();
            TopMost = false;
            mini = false;
            Region = null;
            Padding = new Padding(4);
            Bounds = Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(savedBounds)) ? savedBounds
                                                                                           : Centered(area);
            if (wasMaximized)
                WindowState = FormWindowState.Maximized;
        }
        if (!mini && musicOpen && music != null)
        {
            PlaceMusic();
            music.Visible = true;
            music.Focus();
        }
        Post(new { mini });
    }
    public Player()
    {
        Directory.CreateDirectory(data);
        if (File.Exists(MiniPath))
        {
            try
            {
                lastMini = Json.Deserialize<MiniPosition>(File.ReadAllText(MiniPath));
            }
            catch (Exception)
            {
                lastMini = null;
            }
        }
        ResizeEnd += (s, e) => RememberMini();
        Resize += (s, e) =>
        {
            if (mini && WindowState == FormWindowState.Minimized)
                Post(new { miniMinimized = true });
        };
        FormClosing += (s, e) => RememberMini();
        Text = "LML";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = view.DefaultBackgroundColor = Color.FromArgb(10, 11, 14);
        Bounds = Centered(Screen.FromPoint(Cursor.Position).WorkingArea);
        Padding = new Padding(4);
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        view.SizeChanged += (s, e) => PlaceMusic();
        Shown += async (s, e) =>
        {
            try
            {
                var env = await CoreWebView2Environment.CreateAsync(
                    null, data + "/profile",
                    new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required")
                    { AreBrowserExtensionsEnabled = false });
                await view.EnsureCoreWebView2Async(env);
                web = view.CoreWebView2;
                web.Settings.AreDefaultContextMenusEnabled = false;
                web.Settings.AreDevToolsEnabled = false;
                web.Settings.IsZoomControlEnabled = false;
                web.SetVirtualHostNameToFolderMapping("lml.local", Directory.GetCurrentDirectory(),
                                                      CoreWebView2HostResourceAccessKind.Deny);
                web.NavigationStarting += (a, b) => b.Cancel = b.Uri != url;
                web.NewWindowRequested += (a, b) => b.Handled = true;

                web.WebMessageReceived += async (a, b) =>
                {
                    if (b.Source == url)
                        try
                        {
                            await HandleMsg(Json.Deserialize<Dictionary<string, string>>(b.WebMessageAsJson));
                        }
                        catch (Exception ex)
                        {
                            Post(new { error = ex.Message });
                        }
                };
                web.Navigate(url);
            }
            catch (Exception err)
            {
                File.WriteAllText(data + "/startup.log", err.ToString());
                MessageBox.Show(err.Message);
                Close();
            }
        };
        FormClosing += (s, e) =>
        {
            if ((busy || syncing))
            {
                e.Cancel = true;
                Post(new { error = "請等待下載或同步完成後再關閉" });
            }
        };
    }
    protected override void WndProc(ref Message m)
    {
        if (mini && m.Msg == 0x112 && (m.WParam.ToInt32() & 0xfff0) == 0xf030)
            return;
        base.WndProc(ref m);
        if (m.Msg == 0x24 && m.LParam != IntPtr.Zero)
        {
            // Windows expects maximized position relative to this monitor, including taskbar insets.
            var screen = Screen.FromHandle(m.HWnd);
            var area = screen.WorkingArea;
            var bounds = screen.Bounds;
            var limits = (Limits)Marshal.PtrToStructure(m.LParam, typeof(Limits));
            limits.maxPosition = new Point(area.Left - bounds.Left, area.Top - bounds.Top);
            limits.maxSize = new Point(area.Width, area.Height);
            double scale = ScaleAt(area);
            limits.minTrack = new Point(Math.Min(area.Width, (int)(800 * scale)),
                                        Math.Min(area.Height, (int)(550 * scale)));
            if (mini)
            {
                limits.minTrack = limits.maxTrack = limits.maxSize = new Point(MiniSize(area));
            }
            Marshal.StructureToPtr(limits, m.LParam, false);
            m.Result = IntPtr.Zero;
        }
        if (m.Msg == 0x02E0 && WindowState == FormWindowState.Normal && m.LParam != IntPtr.Zero)
        {
            var r = (DpiRect)Marshal.PtrToStructure(m.LParam, typeof(DpiRect));
            if (mini)
            {
                var size = MiniSize(
                    Screen.FromRectangle(Rectangle.FromLTRB(r.left, r.top, r.right, r.bottom)).WorkingArea);
                Bounds = new Rectangle(new Point(r.left, r.top), size);
                RoundMini();
            }
            else
                Bounds = Rectangle.FromLTRB(r.left, r.top, r.right, r.bottom);
        }
        if (!mini && m.Msg == 132 && WindowState == FormWindowState.Normal)
        {
            var p = PointToClient(Cursor.Position);
            int x = p.X < 5 ? 1 : p.X >= Width - 5 ? 2 : 0, y = p.Y < 5 ? 1 : p.Y >= Height - 5 ? 2 : 0;
            if (x + y > 0)
                m.Result = (IntPtr)(y == 0 ? 9 + x : y == 1 ? 12 + x : 15 + x);
        }
    }
    void Post(object o)
    {
        if (!IsDisposed && InvokeRequired) { BeginInvoke(new Action(()=>Post(o))); return; }
        if (!IsDisposed && web != null)
            web.PostWebMessageAsJson(Json.Serialize(o));
    }
    static string Q(string s)
    {
        return "\"" + s.Replace("\"", "") + "\"";
    }
    static string MissingTools(params string[] names)
    {
        return string.Join(", ", names.Select(n => n + ".exe")
                                      .Where(file => !File.Exists(Path.Combine(tools, file))));
    }
    static ProcessStartInfo Tool(string name, string args)
    {
        return new ProcessStartInfo(Path.Combine(tools, name + ".exe"),
                                    args) { UseShellExecute = false, CreateNoWindow = true,
                                            RedirectStandardOutput = true,
                                            StandardOutputEncoding = Encoding.UTF8 };
    }
    static string Rel(string path)
    {
        return path.Substring(Directory.GetCurrentDirectory().Length + 1).Replace('\\', '/');
    }
    System.Threading.SemaphoreSlim gate = new System.Threading.SemaphoreSlim(1);
    async Task RefreshLibrary()
    {
        await gate.WaitAsync();
        try
        {
            Post(await Task.Run(() => Scan()));
        }
        finally
        {
            gate.Release();
        }
    }
    // Measures songs that have no quality yet, off the page's way, then shows the badges.
    bool filling;
    async void FillQualityLater()
    {
        if (filling)
            return;
        filling = true;
        try
        {
            if (await Task.Run(() => FillQuality()))
                await RefreshLibrary();
        }
        catch (Exception)
        {
        }
        finally
        {
            filling = false;
        }
    }
    async Task HandleMsg(Dictionary<string, string> m)
    {
        if (syncing && !new[] { "min", "max", "close", "drag", "decode", "music", "musicTop", "musicPause", "musicHoles",
                                "siteForget", "siteIcons", "stagePicture" }.Contains(m["cmd"]))
            return;
        switch (m["cmd"])
        {
        case "exportLyrics":
            var lrcName = System.Text.RegularExpressions.Regex.Replace(m["name"] ?? "", @"\.lrc$", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            // Song titles may hold characters Windows rejects in file names (/ : ? " < > |).
            lrcName = lrcName.Trim('.', ' ').Length == 0 ? "lyrics" : Clean(lrcName);
            using (var picker = new SaveFileDialog { Filter = "LRC lyrics (*.lrc)|*.lrc", FileName = lrcName + ".lrc" })
            {
                if (picker.ShowDialog() == DialogResult.OK)
                    File.WriteAllText(picker.FileName, m["value"], Encoding.UTF8);
            }
            break;
        case "readLyrics":
            Post(new { lyricKey = m["key"], lyricText = ReadLyric(m["key"]) });
            break;
        case "lyrics":
        {
            // Lyrics found automatically never replace lyrics the song already has.
            bool automatic = m.ContainsKey("onlyEmpty") && String.Equals(m["onlyEmpty"], "true", StringComparison.OrdinalIgnoreCase);
            lock (dbLock) {
                var library = ReadDb();
                var song = library.tracks.Single(t=>t.id==m["id"]);
                if (automatic && !String.IsNullOrEmpty(song.lyrics)) break;
                song.lyrics=m["value"];
                WriteDb(library);
                Post(new { revision = library.modified });
            }
            if (!automatic) Post(new {notice="歌詞已儲存"});
            break;
        }
        case "sync":
            if (!busy) await StartSync(m);
            else Post(new {syncEnd="請等待下載完成"});
            break;
        case "drag":
            ReleaseCapture();
            SendMessage(Handle, 161, 2, 0);
            break;
        case "min":
            WindowState = FormWindowState.Minimized;
            break;
        case "max":
            ToggleMax();
            break;
        case "close":
            Close();
            break;
        case "mini":
            ToggleMini();
            break;
        case "music":
            await ShowMusic(String.Equals(m["on"], "true", StringComparison.OrdinalIgnoreCase), int.Parse(m["top"]),
                            m.ContainsKey("id") ? m["id"] : "", m.ContainsKey("url") ? m["url"] : "");
            break;
        case "siteForget":
        {
            MusicSite gone;
            if (sites.TryGetValue(m["id"], out gone))
                DropMusic(gone);
            break;
        }
        case "siteIcons":
            TellIcons(Json.Deserialize<string[]>(m["value"]));
            if (m.ContainsKey("fetch"))
                await FetchIcons(Json.Deserialize<string[]>(m["value"]));
            break;
        case "audioInfo":
        {
            string wanted = m["id"];
            var info = await Task.Run(() => AudioInfo(wanted));
            Post(new { audioInfo = wanted, info });
            break;
        }
        case "stagePicture":
            Post(new { stagePicture = StagePicture(m.ContainsKey("image") ? m["image"] : "") });
            break;
        case "refetch":
            await Refetch(Json.Deserialize<string[]>(m["value"]));
            break;
        case "missingSongs":
            Post(new { missingSongs = await Task.Run(() => MissingSongs()) });
            break;
        case "backups":
            Post(await Task.Run(() => BackupPage(null)));
            break;
        case "backupNow":
            await gate.WaitAsync();
            try { await Task.Run(() => Backup(true)); }
            finally { gate.Release(); }
            Post(await Task.Run(() => BackupPage("已備份曲庫")));
            break;
        case "backupDelete":
            await Task.Run(() => DeleteBackup(m["file"]));
            Post(await Task.Run(() => BackupPage("已將備份移至資源回收筒")));
            break;
        case "backupLook":
            Post(new { backupLook = m["file"], look = await Task.Run(() => LookAtBackup(m["file"])) });
            break;
        case "restore":
        case "freshLibrary":
        {
            if (busy)
                throw new Exception("請先等候下載完成");
            string from = m["cmd"] == "restore" ? m["file"] : null;
            busy = true;
            await gate.WaitAsync();
            try { await Task.Run(() => Restore(from)); }
            finally { gate.Release(); busy = false; }
            await RefreshLibrary();
            Post(new { restored = true, gone = await Task.Run(() => MissingSongs().Length), notice = from == null ? "已建立新的曲庫" : "已還原曲庫" });
            break;
        }
        case "musicTop":
            musicTop = int.Parse(m["top"]);
            PlaceMusic();
            break;
        case "musicHoles":
            musicHoles = Json.Deserialize<int[][]>(m["value"]);
            CutMusic();
            break;
        case "musicPause":
            await PauseMusic();
            break;
        case "scan":
            if (mini)
                Post(new { mini });
            if (await Task.Run(() => LibraryLost()))
            {
                // Nothing is written until the user has chosen: an empty catalogue must not replace this one.
                Post(new { broken = true, backups = await Task.Run(() => Backups()) });
                break;
            }
            await RefreshLibrary();
            FillQualityLater();
            BackupLater();
            break;
        case "save":
            // The page sends every playlist; a download may be adding to them right now.
            if (busy) throw new Exception("請先等候下載完成");
            if (m.ContainsKey("uploadId"))
            {
                SaveLists(m["value"], m["uploadId"], m["image"]);
                await RefreshLibrary();
                Post(new { notice = "播放清單封面已更新" });
            }
            else
                Post(new { revision = SaveLists(m["value"]) });
            break;
        case "batchTracks":
            if (busy)
                throw new Exception("請等待下載完成");
            string batchError = null;
            try
            {
                BatchTracks(m["mode"], m["value"]);
            }
            catch (Exception ex)
            {
                batchError = ex.Message;
            }
            await RefreshLibrary();
            if (batchError != null)
            {
                Post(new { error = batchError });
                break;
            }
            Post(new { notice = m["mode"] == "delete" ? "所選音源已刪除" : "已更新歌曲名稱" });
            break;
        case "decode":
            string original = m["file"];
            if (!allowed.Contains(original))
                return;
            string output = await Task.Run(() => Decode(original));
            Post(new { original, output });
            break;
        case "metadata":
            if (busy) throw new Exception("請先等候下載完成");
            EditMetadata(Json.Deserialize<Library>(m["value"]), m["type"], m["key"], m["jpeg"]);
            if (m["type"] == "artist" && m["id"] != m["key"])
                Post(new { renamedArtist = m["id"], newName = m["key"] });
            await RefreshLibrary();
            if (!m.ContainsKey("quiet"))
                Post(new { notice = "已更新資料" });
            break;
        case "deleteSource":
            if (busy)
                throw new Exception("請先等候下載完成");
            RemoveSource(m["id"]);
            await RefreshLibrary();
            Post(new { notice = "音源已刪除" });
            break;
        case "changeArtist":
            if (busy)
                throw new Exception("請先等候下載完成");
            string artistError = null;
            try
            {
                ChangeArtist(m["artist"], m["mode"], m["name"], Json.Deserialize<string[]>(m["albums"]),
                             Json.Deserialize<string[]>(m["tracks"]));
            }
            catch (Exception ex)
            {
                artistError = ex.Message;
            }
            if (artistError == null && m["mode"] == "rename")
                Post(new { renamedArtist = m["artist"], newName = m["name"].Trim() });
            await RefreshLibrary();
            if (artistError != null)
            {
                Post(new { error = artistError });
                break;
            }
            Post(new { notice = m["mode"] == "rename" ? "已更新藝人名稱" :
                m["mode"] == "artist" ? "已刪除藝人，專輯和音源均已保留" : "已刪除藝人、專輯及音源" });
            break;
        case "orderAlbums":
            lock (dbLock) {
                var catalog = ReadDb();
                var idsOrdered = Json.Deserialize<string[]>(m["ids"]);
                var byKey = catalog.albums.ToDictionary(x=>x.id);
                if (idsOrdered.Length != byKey.Count || !new HashSet<string>(idsOrdered).SetEquals(byKey.Keys))
                    throw new IOException("專輯清單已變更，請重新掃描");
                catalog.albums = idsOrdered.Select(key=>byKey[key]).ToList();
                WriteDb(catalog);
            }
            await RefreshLibrary();
            break;
        case "editAlbum":
            if (busy) throw new Exception("請先等候下載完成");
            EditAlbum(m["id"], m.ContainsKey("title") ? m["title"] : null,
                      m.ContainsKey("order") ? Json.Deserialize<string[]>(m["order"]) : null);
            await RefreshLibrary();
            break;
        case "deleteAlbum":
            if (busy)
                throw new Exception("請先等候下載完成");
            string albumError = null;
            try
            {
                RemoveAlbum(m["id"], m["mode"], Json.Deserialize<string[]>(m["tracks"]));
            }
            catch (Exception ex)
            {
                albumError = ex.Message;
            }
            await RefreshLibrary();
            if (albumError != null)
            {
                Post(new { error = albumError });
                break;
            }
            Post(new { notice = m["mode"] == "album" ? "已刪除專輯，所有音源均已保留"
                                                     : "已刪除專輯及音源" });
            break;
        case "openLink":
        {
            // About page links: only https pages on the hosts it shows, opened in the browser.
            Uri link;
            if (Uri.TryCreate(m.ContainsKey("url") ? m["url"] : "", UriKind.Absolute, out link) &&
                link.Scheme == Uri.UriSchemeHttps &&
                new[] { "github.com", "ffmpeg.org", "lrclib.net" }.Contains(link.Host))
                Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
            break;
        }
        case "cancelDownload":
            Cancel();
            break;
        case "pauseDownload":
            Pause(busy && m["mode"] == "pause");
            break;
        case "pickFiles":
        {
            // The import window's "選擇檔案": the paths stay here, the page only gets the names.
            if (busy)
            {
                Post(new { notice = "請先等候下載或匯入完成" });
                break;
            }
            using (var dialog = new OpenFileDialog { Multiselect = true, Title = "選擇要匯入的音檔",
                Filter = "音訊檔|*.mp3;*.m4a;*.aac;*.flac;*.wav;*.ogg;*.opus;*.webm|所有檔案|*.*" })
            {
                if (dialog.ShowDialog(this) != DialogResult.OK)
                    break;
                pickedFiles = dialog.FileNames;
            }
            Post(new { picked = pickedFiles.Select(x => Path.GetFileName(x)).ToArray() });
            break;
        }
        case "importFiles":
        {
            if (busy)
                return;
            if (pickedFiles == null || pickedFiles.Length == 0)
            {
                Post(new { failure = "請先選擇檔案" });
                break;
            }
            var files = pickedFiles;
            pickedFiles = null;
            busy = true;
            try
            {
                if (MissingTools("ffmpeg", "ffprobe").Length != 0)
                {
                    if (MessageBox.Show(this, "首次使用需從 GitHub 下載 yt-dlp、Deno、FFmpeg 元件（約 275 MB）。繼續？", "LML",
                                        MessageBoxButtons.YesNo) != DialogResult.Yes)
                    {
                        Post(new { failure = "已取消安裝元件" });
                        break;
                    }
                    Post(new { status = "正在下載與驗證元件…", added = 0, skipped = 0 });
                    await Task.Run(() => InstallTools());
                }
                var results = new List<Result>();
                string kind = m["kind"];
                var failed = await Task.Run(() => ImportFiles(files, kind, m["folder"], m["target"], m["artist"], results,
                    (i, name) => {
                        var update = new { status = "正在匯入 " + name, position = i + 1, total = files.Length,
                                           added = i, skipped = 0 };
                        if (!IsDisposed)
                            BeginInvoke((Action)(() => Post(update)));
                    }));
                string failure = failed.Count == 0 ? null
                    : failed.Count + " 個檔案無法匯入：" + String.Join("、", failed.Take(3)) + (failed.Count > 3 ? "…" : "");
                bool cancelled = cancelling;
                if (cancelled)
                    failure = "已取消" + (failure == null ? "" : "；" + failure);
                await RefreshLibrary();
                Post(new { done = true, failure, cancelled, results, skipped = 0, total = files.Length,
                           position = cancelled ? results.Count : files.Length, kind });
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
            break;
        }
        case "download":
            if (busy)
                return;
            busy = true;
            try
            {
                if (!await ReadyTools())
                    return;
                var results = new List<Result>();
                var errors = new DownloadErrors(m["kind"] != "Singles");
                string failure = null;
                // One link per line, each downloaded in turn; repeats and blank lines are skipped.
                var links = m["link"].Split('\n').Select(x => x.Trim()).Where(x => x != "")
                                .Distinct(StringComparer.Ordinal).Take(50).ToList();
                var failed = new List<string>();
                string target = m["target"];
                for (int i = 0; i < links.Count && !cancelling; i++)
                {
                    errors.link = i + 1;
                    errors.links = links.Count;
                    errors.position = errors.total = 0;
                    errors.Next();
                    int before = results.Count;
                    try
                    {
                        await Task.Run(() => Download(links[i], m["format"], m["kind"], m["folder"], target,
                                                      m["artist"], results, errors));
                    }
                    catch (Exception ex)
                    {
                        if (!cancelling)
                            failed.Add(links.Count > 1 ? "第 " + (i + 1) + " 個連結：" + ex.Message : ex.Message);
                    }
                    // Every link of an album or playlist download goes into the same one.
                    var made = results.Skip(before).FirstOrDefault(x => x.collection != null);
                    if (m["kind"] != "Singles" && made != null)
                        target = made.collection;
                }
                if (failed.Count > 0)
                    failure = String.Join("\n", failed.Take(5)) + (failed.Count > 5 ? "\n…另有 " + (failed.Count - 5) + " 個連結失敗" : "");
                bool cancelled = cancelling;
                if (cancelled)
                    failure = "已取消" + (failure == null ? "" : "\n" + failure);
                await RefreshLibrary();
                Post(new { done = true, failure, cancelled, results, skipped = errors.Count, total = errors.total,
                           position = errors.position, kind = m["kind"], links = links.Count, failedLinks = failed.Count });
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
            break;
        }
    }
    // yt-dlp and its helpers, fetched the first time they are needed. False when the user says no.
    async Task<bool> ReadyTools()
    {
        if (MissingTools("yt-dlp", "ffmpeg", "ffprobe", "deno").Length == 0)
            return true;
        if (MessageBox.Show(this, "首次使用需從 GitHub 下載 yt-dlp、Deno、FFmpeg 元件（約 275 MB）。繼續？", "LML", MessageBoxButtons.YesNo) != DialogResult.Yes)
        {
            Post(new { failure = "已取消安裝元件" });
            return false;
        }
        Post(new { status = "正在下載與驗證元件…", added = 0, skipped = 0 });
        await Task.Run(() => InstallTools());
        return true;
    }
    static readonly object decodeLock = new object();
    static string Decode(string file)
    {
        lock (decodeLock)
        {
            string key = file + File.GetLastWriteTimeUtc(file).Ticks;
            string hash = BitConverter
                              .ToString(System.Security.Cryptography.SHA256.Create().ComputeHash(
                                  Encoding.UTF8.GetBytes(key)))
                              .Replace("-", "");
            var dir = Directory.CreateDirectory(data + "/audio");
            string output = Path.Combine(dir.FullName, hash + ".flac");
            if (!File.Exists(output))
            {
                foreach (var old in dir.GetFiles("*.flac").OrderByDescending(x => x.LastWriteTimeUtc).Skip(3))
                {
                    try
                    {
                        old.Delete();
                    }
                    catch (IOException)
                    {
                    }
                }
                string temp = output + ".tmp";
                using (var p = Process.Start(Tool(
                           "ffmpeg", "-v error -y -nostdin -protocol_whitelist file -i " +
                                         Q(Path.GetFullPath(file)) + " -vn -c:a flac -f flac " + Q(temp))))
                {
                    p.WaitForExit();
                    if (p.ExitCode != 0)
                        throw new Exception("音訊解碼失敗");
                }
                File.Move(temp, output);
            }
            return Rel(output);
        }
    }
    static string CheckedDir(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new Exception("不支援捷徑資料夾");
        return path;
    }
    static string Clean(string name)
    {
        var clean =
            new string(name.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '＿' : c).ToArray())
                .Trim()
                .TrimEnd('.', ' ');
        if (clean.Length > 70)
            clean = clean.Substring(0, 70).TrimEnd('.', ' ');
        if (clean.Length == 0)
            throw new Exception("請輸入有效的名稱");
        if (System.Text.RegularExpressions.Regex.IsMatch(
                clean, @"^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            clean = "_" + clean;
        return clean;
    }
    class DownloadErrors
    {
        readonly bool batch;
        readonly HashSet<string> skipped = new HashSet<string>();
        public int link = 1, links = 1;
        string last = "", other = "";
        public volatile int Count;
        public int position, total;
        public bool Advance(string line)
        {
            var match = System.Text.RegularExpressions.Regex.Match(
                line, @"^(?:\[download\] Downloading item |LMLPOS:)(\d+)(?: of |/)(\d+)");
            int n, max;
            if (!match.Success || !int.TryParse(match.Groups[1].Value, out n) ||
                !int.TryParse(match.Groups[2].Value, out max) || n < 1 || max < n)
                return false;
            position = n;
            total = max;
            return true;
        }
        // What went wrong with one link says nothing about the next.
        public void Next()
        {
            last = other = "";
        }
        public DownloadErrors(bool multiple)
        {
            batch = multiple;
        }
        public void Read(string text)
        {
            if (String.IsNullOrWhiteSpace(text))
                return;
            text = text.Trim();
            last = text;
            if (!text.StartsWith("ERROR:", StringComparison.OrdinalIgnoreCase))
            {
                if (other == "ERROR:")
                    other = text;
                return;
            }
            if (batch &&
                System.Text.RegularExpressions.Regex.IsMatch(
                    text,
                    @"(?i)\bpremium\b|members[- ]only|only available to (?:this channel.s )?(?:paid )?members|join this channel to get access|available to this channel.s members|付費會員|付费会员|僅限會員|仅限会员|メンバー限定"))
            {
                var match = System.Text.RegularExpressions.Regex.Match(
                    text, @"(?i)\[youtube(?:\:[^\]]+)?\]\s+([\w-]{11}):");
                skipped.Add(match.Success ? match.Groups[1].Value : text);
                Count = skipped.Count;
            }
            else
                other = text;
        }
        public string Failure(int exitCode, int imported)
        {
            if (other != "")
                return other;
            if (Count > 0 && (exitCode == 0 || exitCode == 1))
                return null;
            if (exitCode == 0 && imported > 0)
                return null;
            return last == "" ? "下載未完成，請檢查網路及連結" : last;
        }
    }
    void Progress(DownloadErrors errors, int added, string status, double percent = -1)
    {
        if (errors.links > 1)
            status = "第 " + errors.link + "/" + errors.links + " 個連結 · " + status;
        var update =
            new { status, position = errors.position, total = errors.total, added, skipped = errors.Count, percent };
        if (!IsDisposed)
            BeginInvoke((Action)(() => Post(update)));
    }
    void Download(string link, string fmt, string kind, string folder, string target, string albumArtist,
                  List<Result> results, DownloadErrors errors, string wanted = null)
    {
        Uri u;
        var missing = MissingTools("yt-dlp", "ffmpeg", "ffprobe", "deno");
        if (missing.Length != 0)
            throw new Exception("下載前請先將 " + missing + " 放入 LML.app/tools");
        if (!Uri.TryCreate(link, UriKind.Absolute, out u) || u.Scheme != "https" || link.Contains("\""))
            throw new Exception("請貼上 https:// 開頭的連結");
        if (!"best mp3 m4a opus wav flac aac alac vorbis".Split(' ').Contains(fmt))
            throw new Exception("格式不支援");
        if (!new[] { "Albums", "Playlists", "Singles" }.Contains(kind))
            throw new Exception("無效分類");
        Gate();
        if (kind == "Singles" && wanted == null && ReuseSingle(u, results, albumArtist))
            return;
        if (kind == "Singles" && wanted == null)
            errors.position = errors.total = 1;
        string stage =
            Directory.CreateDirectory(Path.Combine(data, "incoming", Guid.NewGuid().ToString("N"))).FullName;
        string field = kind == "Albums" ? "playlist_title,album,title" : "playlist_title,title";
        string report = "after_move:LML:%(filepath)j\t%(" + field +
                        ")j\t%(playlist_index)03d\t%(id)j\t%(title)j\t%(artist,uploader)j\t%(extractor_key)j\t%(acodec)j\t%(abr)s\t%(webpage_url)j";
        string args =
            "--ignore-config --no-overwrites --windows-filenames --newline --encoding utf-8 --no-warnings --js-runtimes " +
            Q("deno:" + tools + "\\deno.exe") + " --ffmpeg-location " + Q(tools) + " -P " + Q(stage) +
            " -o \"%(title).130B [%(id)s].%(ext)s\" -f bestaudio/best --no-simulate --progress --print " +
            Q(report) +
            (kind == "Singles" ? " --no-playlist --playlist-items 1"
                               : " --yes-playlist --no-abort-on-error") +
            " -- " + Q(u.AbsoluteUri);
        args = "--print " + Q("before_dl:LMLPOS:%(playlist_index)s/%(playlist_count,n_entries)s") +
               " --no-quiet " + args;
        var psi = Tool("yt-dlp", args);
        psi.RedirectStandardError = true;
        psi.StandardErrorEncoding = Encoding.UTF8;
        try
        {
            using (var p = new Process { StartInfo = psi })
            {
                string importError = null;
                p.ErrorDataReceived += (s, e) => errors.Read(e.Data);
                p.Start();
                Hold(p);
                p.BeginErrorReadLine();
                string line;
                while ((line = p.StandardOutput.ReadLine()) != null)
                {
                    if (errors.Advance(line))
                    {
                        Progress(errors, results.Count, "正在取得音訊");
                        continue;
                    }
                    if (line.StartsWith("LML:"))
                    {
                        var parts = line.Substring(4).Split('\t');
                        try
                        {
                            if (parts.Length != 10)
                                throw new Exception("無法辨識下載資訊");
                            var info =
                                parts.Select((x, i) => i == 2 || i == 8 || x == "NA" ? x : Json.Deserialize<string>(x))
                                    .ToArray();
                            Gate();
                            Progress(errors, results.Count, "正在匯入音樂庫");
                            var result = Import(stage, kind, folder, target, fmt, info, albumArtist, wanted);
                            if (kind != "Singles")
                                target = result.collection;
                            results.Add(result);
                            Progress(errors, results.Count, "已匯入音樂庫");
                        }
                        catch (Exception ex)
                        {
                            importError = ex.Message;
                        }
                        continue;
                    }
                    var percent =
                        System.Text.RegularExpressions.Regex.Match(line, @"^\[download\]\s+(\d+(?:\.\d+)?%)");
                    double share;
                    if (percent.Success && double.TryParse(percent.Groups[1].Value.TrimEnd('%'), System.Globalization.NumberStyles.Float,
                                                           System.Globalization.CultureInfo.InvariantCulture, out share))
                        Progress(errors, results.Count, "下載中 " + percent.Groups[1].Value, share);
                }
                p.WaitForExit();
                Hold(null);
                string failure = importError ?? errors.Failure(p.ExitCode, results.Count);
                if (failure != null)
                    throw new Exception(failure);
            }
        }
        finally
        {
            Hold(null);
            // A stopped yt-dlp may still hold its partial file for a moment.
            if (cancelling)
                System.Threading.Thread.Sleep(600);
            // The stage folder belongs to this download only: imported songs were moved out,
            // whatever is left is a partial download or a failed conversion.
            try { Directory.Delete(stage, true); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
    }
}
