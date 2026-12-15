using System;
using System.IO;
using System.Linq;
using System.IO.Compression;
using System.Net;

partial class Player
{
    public sealed class Release
    {
        public Asset[] assets { get; set; }
    }
    public sealed class Asset
    {
        public string name { get; set; }
        public string digest { get; set; }
        public string browser_download_url { get; set; }
    }
    static void FetchTools(string repository, string assetName, params string[] binaries)
    {
        if (binaries.All(n => File.Exists(Path.Combine(tools, n))))
            return;
        Directory.CreateDirectory(tools);
        string tmp = Path.Combine(tools, Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            using (var webClient = new WebClient())
            {
                webClient.Headers.Add("User-Agent", "LocalMusicLibrary");
                string url = "https://api.github.com/repos/" + repository + "/releases/latest";
                var asset = Json.Deserialize<Release>(webClient.DownloadString(url))
                                .assets.Single(a => a.name == assetName);
                if (!asset.browser_download_url.StartsWith("https://github.com/" + repository +
                                                               "/releases/download/",
                                                           StringComparison.OrdinalIgnoreCase))
                    throw new IOException("元件來源錯誤");
                webClient.DownloadFile(asset.browser_download_url, tmp);
                if (asset.digest != "sha256:" + Digest(File.ReadAllBytes(tmp)))
                    throw new IOException("下載元件驗證失敗");
            }
            if (assetName.EndsWith(".exe"))
                File.Move(tmp, Path.Combine(tools, assetName));
            else
                using (var archive = ZipFile.OpenRead(tmp)) foreach (string name in binaries)
                {
                    var path = Path.Combine(tools, name);
                    if (File.Exists(path))
                        continue;
                    var entry = archive.Entries.Single(e => e.Name == name);
                    string part = tmp + name;
                    try
                    {
                        entry.ExtractToFile(part);
                        File.Move(part, path);
                    }
                    finally
                    {
                        if (File.Exists(part))
                            File.Delete(part);
                    }
                }
        }
        finally
        {
            if (File.Exists(tmp))
                File.Delete(tmp);
        }
    }
    static void InstallTools()
    {
        FetchTools("yt-dlp/yt-dlp", "yt-dlp.exe", "yt-dlp.exe");
        FetchTools("denoland/deno", "deno-x86_64-pc-windows-msvc.zip", "deno.exe");
        FetchTools("FFmpeg-Builds/FFmpeg-Builds", "ffmpeg-master-latest-win64-gpl.zip", "ffmpeg.exe",
                   "ffprobe.exe");
    }
}
