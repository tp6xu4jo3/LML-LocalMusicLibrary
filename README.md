# LML · Local Music Library

Windows 本機音樂播放器，支援播放清單、沉浸動畫和 Android USB 同步。

[網頁預覽](https://tp6xu4jo3.github.io/LML-LocalMusicLibrary/) · [手機安裝與同步](Android/使用說明.md)

- **Windows x64**　下載整份專案並解壓縮，保留目錄結構，開啟 `LML.exe`。需有 Microsoft Edge WebView2 Runtime。
- **匯入**　自行將 `ffmpeg.exe` 和 `ffprobe.exe` 放入 `LML.app/tools/`，將音檔放到 `Music/Audio/` 後重新開啟。使用下載功能另需 `yt-dlp.exe` 和 `deno.exe`。
- **網頁版**　使用 HTML、CSS 和 JavaScript，在瀏覽器直接播放選取的本機音檔。專案不附歌曲或專輯封面。

自行建置 Windows 版可使用 Visual Studio 2022 C++ 工具執行 `LML.app/src/usb.cmd`，再用 PowerShell 7 執行 `LML.app/src/build.ps1`。
