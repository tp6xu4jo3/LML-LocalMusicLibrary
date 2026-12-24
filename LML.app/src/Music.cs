using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// The music sites: each a browser view of its own that slides in under LML's header. They are plain
// web pages to LML. They get no messages, no virtual host and no access to the library, and LML's
// player only plays the library.
partial class Player
{
    const double musicMs = 340;
    // A site draws its page by script long after it has loaded, so words on the page mean it is there.
    const string musicDrawn =
        "location.protocol=='https:'&&!!document.body&&document.body.innerText.trim().length>80";
    class MusicSite
    {
        public string id, url;
        public WebView2 view;
        // Until ready the view waits out of sight and LML's page shows a spinner in its place.
        public bool ready, failed, playing;
        public int loads;
        public bool Made { get { return view != null && view.CoreWebView2 != null; } }
    }
    readonly Dictionary<string, MusicSite> sites = new Dictionary<string, MusicSite>();
    // The site in the tab.
    MusicSite shown;
    WebView2 music { get { return shown == null ? null : shown.view; } }
    bool musicOpen;
    // Header height in device pixels, as the page measured it.
    int musicTop;
    // How far right of its place the view is: 0 shown, 1 a full width away.
    double musicShift = 1, musicFrom;
    Timer musicTimer;
    readonly Stopwatch musicClock = new Stopwatch();
    // LML windows that show through the view: x, y, width, height and corner radius on LML's page.
    int[][] musicHoles = new int[0][];

    static string SiteUrl(string url)
    {
        Uri link;
        if (!Uri.TryCreate(url, UriKind.Absolute, out link) || link.Scheme != Uri.UriSchemeHttps)
            throw new Exception("網站網址需以 https:// 開頭");
        return link.AbsoluteUri;
    }
    Rectangle SiteBounds(double shift)
    {
        var area = view.Bounds;
        return new Rectangle(area.Left + (int)Math.Round(area.Width * shift), area.Top + musicTop,
                             Math.Max(1, area.Width), Math.Max(1, area.Height - musicTop));
    }
    void PlaceMusic()
    {
        if (mini || WindowState == FormWindowState.Minimized)
            return;
        foreach (var site in sites.Values)
            if (site.view != null && site != shown)
                site.view.Bounds = SiteBounds(1);
        if (music == null)
            return;
        music.Bounds = SiteBounds(shown.ready ? musicShift : 1);
        CutMusic();
    }
    void CutMusic()
    {
        if (music == null || (musicHoles.Length == 0 && music.Region == null))
            return;
        var old = music.Region;
        Region region = null;
        if (musicHoles.Length > 0)
        {
            region = new Region(new Rectangle(Point.Empty, music.Size));
            foreach (var hole in musicHoles)
            {
                int x = view.Left + hole[0] - music.Left, y = view.Top + hole[1] - music.Top;
                int w = hole[2], h = hole[3], d = hole[4] * 2;
                if (w < 1 || h < 1)
                    continue;
                using (var path = new System.Drawing.Drawing2D.GraphicsPath())
                {
                    if (d < 2)
                        path.AddRectangle(new Rectangle(x, y, w, h));
                    else
                    {
                        path.AddArc(x, y, d, d, 180, 90);
                        path.AddArc(x + w - d, y, d, d, 270, 90);
                        path.AddArc(x + w - d, y + h - d, d, d, 0, 90);
                        path.AddArc(x, y + h - d, d, d, 90, 90);
                        path.CloseFigure();
                    }
                    region.Exclude(path);
                }
            }
        }
        music.Region = region;
        if (old != null)
            old.Dispose();
    }
    void ReadyMusic(MusicSite site, bool ready)
    {
        site.ready = ready;
        if (site != shown)
            return;
        Post(new { musicReady = ready });
        PlaceMusic();
        // Not while the list of sites or another LML window is open over it: losing the keyboard closes it.
        if (ready && musicOpen && music != null && musicHoles.Length == 0 && (musicTimer == null || !musicTimer.Enabled))
            music.Focus();
    }
    async void LoadMusic(MusicSite site)
    {
        int load = ++site.loads;
        var made = site.view;
        ReadyMusic(site, false);
        try
        {
            made.CoreWebView2.Navigate(site.url);
            for (int tries = 0; tries < 100; tries++)
            {
                await Task.Delay(150);
                if (site.view != made || load != site.loads || site.ready)
                    return;
                if (await made.CoreWebView2.ExecuteScriptAsync(musicDrawn) == "true")
                    break;
            }
        }
        catch (Exception)
        {
            // The view closed or its process ended meanwhile; ProcessFailed clears it away.
        }
        if (site.view == made && load == site.loads && !site.ready)
            ReadyMusic(site, true);
    }
    void SlideMusic(bool open)
    {
        musicOpen = open;
        Post(new { music = open, tab = shown == null ? "" : shown.id });
        musicFrom = musicShift;
        musicClock.Restart();
        if (musicTimer == null)
        {
            musicTimer = new Timer { Interval = 10 };
            musicTimer.Tick += (s, e) =>
            {
                double left = 1 - Math.Min(1, musicClock.ElapsedMilliseconds / musicMs);
                double target = musicOpen ? 0 : 1;
                musicShift = target + (musicFrom - target) * left * left * left;
                PlaceMusic();
                if (left > 0)
                    return;
                musicTimer.Stop();
                if (music == null)
                    return;
                if (musicOpen)
                {
                    if (shown.ready && musicHoles.Length == 0)
                        music.Focus();
                }
                else
                {
                    // Hidden, not closed: the page stays as it was and its music keeps playing.
                    view.Focus();
                    music.Visible = false;
                }
            };
        }
        PlaceMusic();
        if (music != null)
            music.Visible = true;
        musicTimer.Start();
    }
    async Task ShowMusic(bool open, int top, string id, string url)
    {
        musicTop = Math.Max(0, top);
        if (mini || (!open && !musicOpen))
            return;
        if (!open)
        {
            SlideMusic(false);
            return;
        }
        var site = Remember(id, url);
        if (musicOpen && site == shown)
            return;
        // From one site to another the new one simply takes the place of the old.
        if (shown != null && shown != site && shown.view != null)
        {
            // Hidden with the keyboard still in it, it would pass that on to LML's search field, which
            // leads out of the tab.
            if (shown.view.ContainsFocus)
                view.Focus();
            shown.view.Visible = false;
        }
        shown = site;
        bool fresh = site.view == null;
        Post(new { musicReady = site.ready });
        var opening = fresh ? OpenSite(site) : null;
        // Also when the tab is open already: the page learns here which site it shows.
        SlideMusic(true);
        site.view.BringToFront();
        if (fresh)
            await opening;
        else if (site.Made && site.failed)
            LoadMusic(site);
    }
    MusicSite Remember(string id, string url)
    {
        url = SiteUrl(url);
        MusicSite site;
        if (sites.TryGetValue(id, out site) && site.url != url)
        {
            DropMusic(site);
            site = null;
        }
        if (site == null)
            sites[id] = site = new MusicSite { id = id, url = url };
        return site;
    }
    // Sites share one browser profile. Where one apart from LML's own is there already, the sign-ins
    // are in it. Extensions kept in it are not loaded (LML.cs).
    async Task Ensure(WebView2 made)
    {
        if (Directory.Exists(data + "/profile/EBWebView/WV2Profile_music"))
        {
            var options = web.Environment.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "music";
            await made.EnsureCoreWebView2Async(web.Environment, options);
        }
        else
            await made.EnsureCoreWebView2Async(web.Environment);
    }
    WebView2 NewView()
    {
        var made = new WebView2 { DefaultBackgroundColor = Color.FromArgb(3, 3, 3), BackColor = Color.FromArgb(3, 3, 3) };
        made.Bounds = SiteBounds(1);
        Controls.Add(made);
        return made;
    }
    async Task OpenSite(MusicSite site)
    {
        var made = site.view = NewView();
        try
        {
            await Ensure(made);
            PrepareMusic(site);
            LoadMusic(site);
        }
        catch (Exception)
        {
            if (site.view == made)
                DropMusic(site);
            throw;
        }
    }
    void DropMusic(MusicSite site)
    {
        var old = site.view;
        site.view = null;
        site.ready = site.failed = site.playing = false;
        site.loads++;
        sites.Remove(site.id);
        if (shown == site)
        {
            shown = null;
            musicShift = 1;
            Post(new { musicReady = false });
            if (musicOpen)
            {
                musicOpen = false;
                Post(new { music = false, tab = "" });
            }
            view.Focus();
        }
        if (old != null)
        {
            Controls.Remove(old);
            old.Dispose();
        }
    }
    // Sign-in pages that must be able to answer the page that opened them get a window of their own.
    static readonly string[] signIn = { "accounts.google.com", "accounts.spotify.com", "challenge.spotify.com",
                                        "www.facebook.com", "m.facebook.com", "appleid.apple.com", "access.line.me" };
    void PrepareMusic(MusicSite site)
    {
        var made = site.view;
        var page = made.CoreWebView2;
        page.Settings.IsWebMessageEnabled = false;
        page.Settings.AreHostObjectsAllowed = false;
        page.Settings.AreDevToolsEnabled = false;
        page.Settings.IsStatusBarEnabled = false;
        string home = new Uri(site.url).Host;
        page.NavigationStarting += (s, e) => e.Cancel = !e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
        page.NavigationCompleted += (s, e) =>
        {
            site.failed = !e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled &&
                          e.WebErrorStatus != CoreWebView2WebErrorStatus.ConnectionAborted;
            // The browser's own error page is worth seeing at once.
            if (site.failed && !site.ready)
                ReadyMusic(site, true);
        };
        page.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
        page.NewWindowRequested += (s, e) =>
        {
            // The site's own links stay in the tab; other sites open in the usual browser.
            Uri link;
            bool good = Uri.TryCreate(e.Uri, UriKind.Absolute, out link) && link.Scheme == Uri.UriSchemeHttps;
            if (good && e.IsUserInitiated && signIn.Contains(link.Host) && home != "music.youtube.com")
                return;
            e.Handled = true;
            if (!e.IsUserInitiated || !good)
                return;
            if (link.Host == home || link.Host == "accounts.google.com")
                page.Navigate(link.AbsoluteUri);
            else
                Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
        };
        page.FaviconChanged += (s, e) => KeepIcon(home, page);
        // Only one player is heard at a time.
        page.IsDocumentPlayingAudioChanged += async (s, e) =>
        {
            if (site.view != made)
                return;
            site.playing = page.IsDocumentPlayingAudio;
            if (!site.playing)
                return;
            Post(new { musicPlaying = site.id });
            foreach (var other in sites.Values.Where(x => x != site && x.playing).ToList())
                await PauseSite(other);
        };
        page.ProcessFailed += (s, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited ||
                e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                BeginInvoke(new Action(() =>
                {
                    if (site.view == made)
                        DropMusic(site);
                }));
        };
    }
    // ---- The sites' own icons, kept beside LML's data and shown in the list of sites.
    static string IconPath(string host)
    {
        return data + "/sites/" + Clean(host) + ".png";
    }
    async void KeepIcon(string host, CoreWebView2 page)
    {
        try
        {
            if (new Uri(page.Source).Host != host || page.FaviconUri == "")
                return;
            using (var icon = await page.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png))
            using (var bytes = new MemoryStream())
            {
                icon.CopyTo(bytes);
                if (bytes.Length < 60)
                    return;
                Directory.CreateDirectory(data + "/sites");
                if (File.Exists(IconPath(host)))
                    return;
                File.WriteAllBytes(IconPath(host), bytes.ToArray());
            }
            TellIcons(new[] { host });
        }
        catch (Exception)
        {
            // The list shows the site's name instead.
        }
    }
    readonly HashSet<string> iconsAsked = new HashSet<string>();
    // Some servers compress whether asked to or not.
    sealed class IconClient : System.Net.WebClient
    {
        protected override System.Net.WebRequest GetWebRequest(Uri address)
        {
            var asked = (System.Net.HttpWebRequest)base.GetWebRequest(address);
            asked.AutomaticDecompression = System.Net.DecompressionMethods.GZip | System.Net.DecompressionMethods.Deflate;
            asked.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
            asked.Timeout = 15000;
            return asked;
        }
    }
    static int IconWidth(string file)
    {
        try
        {
            using (var picture = new Bitmap(file))
                return picture.Width;
        }
        catch (Exception)
        {
            return 0;
        }
    }
    static string Attribute(string tag, string name)
    {
        var found = System.Text.RegularExpressions.Regex.Match(tag, "\\b" + name + "=(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))");
        return System.Net.WebUtility.HtmlDecode(found.Groups[1].Value + found.Groups[2].Value + found.Groups[3].Value);
    }
    static string Field(Dictionary<string, object> from, string name)
    {
        object value;
        return from.TryGetValue(name, out value) ? Convert.ToString(value) : "";
    }
    // The largest picture a site offers: the icons its page names, and those of its installable app.
    static byte[] FindIcon(string host, int have)
    {
        System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12;
        using (var client = new IconClient { Encoding = System.Text.Encoding.UTF8 })
        {
            var home = new Uri("https://" + host + "/");
            Uri best = new Uri(home, "/favicon.ico");
            int width = 0;
            Action<Uri, string, string> offer = (from, address, sizes) =>
            {
                var size = System.Text.RegularExpressions.Regex.Match(sizes, "(\\d+)x");
                int wide = size.Success ? int.Parse(size.Groups[1].Value) : 1;
                Uri at;
                if (address != "" && wide > width && wide <= 512 && Uri.TryCreate(from, address, out at))
                {
                    best = at;
                    width = wide;
                }
            };
            string app = "";
            foreach (System.Text.RegularExpressions.Match link in System.Text.RegularExpressions.Regex.Matches(client.DownloadString(home), "<link[^>]+>"))
            {
                string rel = Attribute(link.Value, "rel"), href = Attribute(link.Value, "href");
                if (rel == "manifest")
                    app = href;
                else if (rel.Contains("icon") && !rel.Contains("mask") && !href.Contains(".svg"))
                    offer(home, href, rel.Contains("apple") && Attribute(link.Value, "sizes") == "" ? "180x" : Attribute(link.Value, "sizes"));
            }
            if (app != "" && host != "open.spotify.com")
                try
                {
                    var at = new Uri(home, app);
                    var listed = Json.Deserialize<Dictionary<string, object>>(client.DownloadString(at));
                    foreach (var one in ((System.Collections.IEnumerable)listed["icons"]).OfType<Dictionary<string, object>>())
                        if (Field(one, "purpose") != "maskable" && !Field(one, "src").Contains(".svg"))
                            offer(at, Field(one, "src"), Field(one, "sizes"));
                }
                catch (Exception)
                {
                    // The page's own icons are enough.
                }
            // StreetVoice's page names a small icon only.
            if (host == "streetvoice.com" || host == "www.streetvoice.com")
                offer(home, "https://akstatic.streetvoice.com/asset/images/sv-icon@2x.png", "160x160");
            // Spotify's own mark as its newsroom gives it, as large in its square as the other sites'. The
            // icon of its app has it small on black.
            if (host == "open.spotify.com")
                offer(home, "https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_Green.png", "512x512");
            if (best.Scheme != Uri.UriSchemeHttps)
                return null;
            var bytes = client.DownloadData(best);
            string type = client.ResponseHeaders["Content-Type"] ?? "";
            if (bytes.Length < 60 || bytes.Length > 500000 || !type.StartsWith("image/") || type.Contains("svg"))
                return null;
            using (var picture = new Bitmap(new MemoryStream(bytes)))
                return picture.Width <= have ? null : bytes;
        }
    }
    // Wide enough to look sharp. One of Spotify's kept by an earlier version was cut from another.
    static bool IconGood(string host)
    {
        int width = IconWidth(IconPath(host));
        return host == "open.spotify.com" ? width > 500 : width >= 96;
    }
    // Asked once, when the sites are first listed, for icons missing or too small to look sharp.
    async Task FetchIcons(string[] hosts)
    {
        foreach (var host in hosts.Where(h => Uri.CheckHostName(h) == UriHostNameType.Dns && !IconGood(h) && iconsAsked.Add(h)).ToArray())
        {
            var name = host;
            await Task.Run(() =>
            {
                try
                {
                    var bytes = FindIcon(name, name == "open.spotify.com" ? 0 : IconWidth(IconPath(name)));
                    if (bytes == null)
                        return;
                    Directory.CreateDirectory(data + "/sites");
                    File.WriteAllBytes(IconPath(name), bytes);
                }
                catch (Exception)
                {
                    // The icon already there, or the site's name, is shown instead.
                }
            });
            TellIcons(new[] { host });
        }
    }
    void TellIcons(string[] hosts)
    {
        foreach (var host in hosts)
        {
            var file = new FileInfo(IconPath(host));
            if (file.Exists)
                Post(new { siteIcon = host, file = "/" + Rel(file.FullName) + "?" + file.LastWriteTimeUtc.Ticks });
        }
    }
    // A player the page keeps to itself is out of reach: such a page rests until it is shown again.
    async Task PauseSite(MusicSite site)
    {
        if (!site.Made || site.view.CoreWebView2.IsSuspended)
            return;
        var made = site.view;
        await made.CoreWebView2.ExecuteScriptAsync("document.querySelectorAll('video,audio').forEach(function(m){m.pause()})");
        for (int i = 0; i < 20 && site.view == made && site.playing; i++)
        {
            await Task.Delay(150);
            if (i > 3 && site.view == made && site.playing && !made.Visible && await made.CoreWebView2.TrySuspendAsync())
                return;
        }
    }
    async Task PauseMusic()
    {
        foreach (var site in sites.Values.ToList())
            await PauseSite(site);
    }
}
