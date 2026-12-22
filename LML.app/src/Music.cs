using System;
using System.Diagnostics;
using System.Drawing;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// The YouTube Music tab: a second browser view that slides in under LML's header. It is a plain
// web page to LML. It gets no messages, no virtual host and no access to the library.
partial class Player
{
    const string musicUrl = "https://music.youtube.com/";
    const double musicMs = 340;
    // The site draws its page by script long after it has loaded, so words on the page mean it is there.
    const string musicDrawn =
        "location.protocol=='https:'&&!!document.body&&document.body.innerText.trim().length>80";
    WebView2 music;
    // Until musicReady the view waits out of sight and LML's page shows a spinner in its place.
    bool musicOpen, musicFailed, musicReady;
    int musicLoads;
    // Header height in device pixels, as the page measured it.
    int musicTop;
    // How far right of its place the view is: 0 shown, 1 a full width away.
    double musicShift = 1, musicFrom;
    Timer musicTimer;
    readonly Stopwatch musicClock = new Stopwatch();
    // LML windows that show through the view: x, y, width, height and corner radius on LML's page.
    int[][] musicHoles = new int[0][];

    void PlaceMusic()
    {
        if (music == null || WindowState == FormWindowState.Minimized)
            return;
        var area = view.Bounds;
        music.Bounds = new Rectangle(area.Left + (int)Math.Round(area.Width * (musicReady ? musicShift : 1)), area.Top + musicTop,
                                     Math.Max(1, area.Width), Math.Max(1, area.Height - musicTop));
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
    void ReadyMusic(bool ready)
    {
        musicReady = ready;
        Post(new { musicReady = ready });
        PlaceMusic();
        if (ready && musicOpen && music != null && !musicTimer.Enabled)
            music.Focus();
    }
    async void LoadMusic(WebView2 made)
    {
        int load = ++musicLoads;
        ReadyMusic(false);
        try
        {
            made.CoreWebView2.Navigate(musicUrl);
            for (int tries = 0; tries < 100; tries++)
            {
                await Task.Delay(150);
                if (music != made || load != musicLoads || musicReady)
                    return;
                if (await made.CoreWebView2.ExecuteScriptAsync(musicDrawn) == "true")
                    break;
            }
        }
        catch (Exception)
        {
            // The view closed or its process ended meanwhile; ProcessFailed clears it away.
        }
        if (music == made && load == musicLoads && !musicReady)
            ReadyMusic(true);
    }
    void SlideMusic(bool open)
    {
        musicOpen = open;
        Post(new { music = open });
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
                    if (musicReady)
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
    async Task ShowMusic(bool open, int top)
    {
        musicTop = Math.Max(0, top);
        if (open == musicOpen || mini)
            return;
        if (open && music == null)
        {
            var made = music = new WebView2 { DefaultBackgroundColor = Color.FromArgb(3, 3, 3),
                                              BackColor = Color.FromArgb(3, 3, 3) };
            PlaceMusic();
            Controls.Add(made);
            made.BringToFront();
            SlideMusic(true);
            try
            {
                await made.EnsureCoreWebView2Async(web.Environment);
                PrepareMusic(made);
                LoadMusic(made);
            }
            catch (Exception)
            {
                if (music == made)
                    DropMusic();
                throw;
            }
            return;
        }
        SlideMusic(open);
        if (open && musicFailed && music.CoreWebView2 != null)
            LoadMusic(music);
    }
    void DropMusic()
    {
        var old = music;
        music = null;
        musicFailed = false;
        musicShift = 1;
        ReadyMusic(false);
        if (musicOpen)
        {
            musicOpen = false;
            Post(new { music = false });
        }
        if (old != null)
        {
            Controls.Remove(old);
            old.Dispose();
        }
        view.Focus();
    }
    void PrepareMusic(WebView2 made)
    {
        var page = made.CoreWebView2;
        page.Settings.IsWebMessageEnabled = false;
        page.Settings.AreHostObjectsAllowed = false;
        page.Settings.AreDevToolsEnabled = false;
        page.Settings.IsStatusBarEnabled = false;
        page.NavigationStarting += (s, e) => e.Cancel = !e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
        page.NavigationCompleted += (s, e) =>
        {
            musicFailed = !e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled;
            // The browser's own error page is worth seeing at once.
            if (musicFailed && !musicReady)
                ReadyMusic(true);
        };
        page.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
        page.NewWindowRequested += (s, e) =>
        {
            // YouTube Music's own links stay in the tab; other sites open in the usual browser.
            e.Handled = true;
            Uri link;
            if (!e.IsUserInitiated || !Uri.TryCreate(e.Uri, UriKind.Absolute, out link) ||
                link.Scheme != Uri.UriSchemeHttps)
                return;
            if (link.Host == "music.youtube.com" || link.Host == "accounts.google.com")
                page.Navigate(link.AbsoluteUri);
            else
                Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
        };
        // Only one of the two players is heard at a time.
        page.IsDocumentPlayingAudioChanged += (s, e) =>
        {
            if (page.IsDocumentPlayingAudio)
                Post(new { musicPlaying = true });
        };
        page.ProcessFailed += (s, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited ||
                e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                BeginInvoke(new Action(() =>
                {
                    if (music == made)
                        DropMusic();
                }));
        };
    }
    async Task PauseMusic()
    {
        if (music != null && music.CoreWebView2 != null)
            await music.CoreWebView2.ExecuteScriptAsync(
                "document.querySelectorAll('video,audio').forEach(function(m){m.pause()})");
    }
}
