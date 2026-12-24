# 第三方授權（Third-party licenses）

LML 自有部分的授權見 [LICENSE](LICENSE)。LML 的非商業限制只適用於 LML 自有部分；下列第三方元件、資料與音樂各依其本身的條款使用。授權全文放在 [licenses/](licenses/) 資料夾，安裝後也能在 App 的「設定 → 授權」查看。

以下依 LML v2.1.5 的發佈檔實際內容整理。「內含」表示檔案隨安裝包或 App 一起散布；「執行時下載」表示 LML 在使用者裝置上直接從上游官方位置下載，未經 LML 重新散布。

## 依平台

### Windows（LML-Setup.exe）

| 元件 | 版本 | 方式 | 授權 | 全文 |
| --- | --- | --- | --- | --- |
| Microsoft Edge WebView2 SDK | 隨附 DLL | 內含 | Microsoft 授權 | [WebView2-LICENSE.txt](licenses/WebView2-LICENSE.txt)、[WebView2-NOTICE.txt](licenses/WebView2-NOTICE.txt) |
| OpenCC 字形表 | — | 內含（轉換後） | Apache-2.0 | [OpenCC.txt](licenses/OpenCC.txt)、[Apache-2.0.txt](licenses/Apache-2.0.txt) |
| Android App（LML.apk） | — | 內含，供「更新手機 App」使用 | 見下方 Android | — |
| Kevin MacLeod 示範曲 | 11 首 | 內含 | 作者標示為公有領域 | [docs/sample/album.json](docs/sample/album.json) |
| yt-dlp（yt-dlp.exe） | 最新版 | 執行時下載 | Unlicense；PyInstaller 執行檔整體為 GPLv3+ | [yt-dlp.txt](licenses/yt-dlp.txt)、[上游說明](https://github.com/yt-dlp/yt-dlp#license) |
| Deno | 最新版 | 執行時下載 | MIT | [Deno.txt](licenses/Deno.txt) |
| FFmpeg（FFmpeg-Builds win64-gpl） | 最新版 | 執行時下載 | GPL-3.0 | [GPL-3.0.txt](licenses/GPL-3.0.txt)、[FFmpeg 授權](https://ffmpeg.org/legal.html) |

### Android（LML.apk）

| 元件 | 版本 | 方式 | 授權 | 全文 |
| --- | --- | --- | --- | --- |
| youtubedl-android 原生元件：`libpython.so`、`libqjs.so`（library）、`libffmpeg.so`（ffmpeg） | 0.18.1（io.github.junkfood02） | 內含 | GPL-3.0 | [GPL-3.0.txt](licenses/GPL-3.0.txt)、[上游原始碼](https://github.com/JunkFood02/youtubedl-android) |
| FFmpeg（youtubedl-android 的建置，`--enable-gpl --enable-version3`，含 x264、x265） | 隨 0.18.1 | 內含載入器；主程式執行時下載 | GPL-3.0 | [GPL-3.0.txt](licenses/GPL-3.0.txt)、[FFmpeg 授權](https://ffmpeg.org/legal.html) |
| QuickJS | 隨 0.18.1 | 內含 | MIT | [QuickJS.txt](licenses/QuickJS.txt) |
| Python | 隨 0.18.1 | 執行時下載 | PSF-2.0 | [Python.txt](licenses/Python.txt) |
| yt-dlp（zipimport 版） | 2026.12.12 | 執行時下載 | Unlicense；內含 Meriyah（ISC）、Astring（MIT） | [yt-dlp.txt](licenses/yt-dlp.txt) |
| OpenCC 字形表 | — | 內含（轉換後） | Apache-2.0 | [OpenCC.txt](licenses/OpenCC.txt)、[Apache-2.0.txt](licenses/Apache-2.0.txt) |

Android 以獨立程序（`ProcessBuilder`）啟動 Python 與 FFmpeg，LML 自有程式碼不與它們連結。網站分頁使用手機內建的 Android System WebView，不隨 App 散布。

### iPhone（LML.ipa）

| 元件 | 版本 | 方式 | 授權 | 全文 |
| --- | --- | --- | --- | --- |
| Python | 3.13（Python-Apple-support 3.13-b19） | 內含 | PSF-2.0 | [Python.txt](licenses/Python.txt) |
| Python-Apple-support | 3.13-b19 | 內含 | MIT | [Python-Apple-support.txt](licenses/Python-Apple-support.txt) |
| OpenSSL | 3.5.10 | 內含（Python-Apple-support） | Apache-2.0 | [Apache-2.0.txt](licenses/Apache-2.0.txt) |
| libFFI | 3.4.7 | 內含（Python-Apple-support） | MIT | [libffi.txt](licenses/libffi.txt) |
| bzip2 | 1.0.8 | 內含（Python-Apple-support） | bzip2 授權 | [bzip2.txt](licenses/bzip2.txt) |
| XZ Utils（liblzma） | 5.6.4 | 內含（Python-Apple-support） | 0BSD | [xz.txt](licenses/xz.txt) |
| mpdecimal（libmpdec） | 4.0.0 | 內含（Python-Apple-support） | BSD-2-Clause | [mpdecimal.txt](licenses/mpdecimal.txt) |
| yt-dlp（zipimport 版） | 2026.12.12 | 內含 | Unlicense；內含 Meriyah（ISC）、Astring（MIT） | [yt-dlp.txt](licenses/yt-dlp.txt) |
| certifi | 2026.11.20 | 內含 | MPL-2.0 | [certifi.txt](licenses/certifi.txt)、[MPL-2.0.txt](licenses/MPL-2.0.txt) |
| OpenCC 字形表 | — | 內含（轉換後） | Apache-2.0 | [OpenCC.txt](licenses/OpenCC.txt)、[Apache-2.0.txt](licenses/Apache-2.0.txt) |
| Kevin MacLeod 示範曲 | 11 首（轉為 M4A） | 內含 | 作者標示為公有領域 | [docs/sample/album.json](docs/sample/album.json) |

## GPL 元件的原始碼

LML 未修改上述 GPL 元件，使用的是上游發佈的原樣檔案。對應原始碼與建置方式：

- youtubedl-android 0.18.1：Maven 套件 [io.github.junkfood02:youtubedl-android](https://repo.maven.apache.org/maven2/io/github/junkfood02/youtubedl-android/)（含 `library-0.18.1-sources.jar`），專案 [JunkFood02/youtubedl-android](https://github.com/JunkFood02/youtubedl-android)（fork 自 [yausername/youtubedl-android](https://github.com/yausername/youtubedl-android)）。
- Python 與 FFmpeg 原生檔的建置方式：上游的 `BUILD_PYTHON.md`、`BUILD_FFMPEG.md`，以 [termux-packages](https://github.com/termux/termux-packages) 建置。
- FFmpeg 原始碼：[ffmpeg.org](https://ffmpeg.org/download.html)。

## 服務

- **LRCLIB**（[lrclib.net](https://lrclib.net/)）：找歌詞時呼叫其 API，只送出自己曲庫歌曲的歌名、藝人與長度。自動尋找可在設定關閉。LML 不散布 LRCLIB 的程式；歌詞的著作權屬原權利人。
- **YouTube Music**：三個平台的分頁直接顯示官方網站。連結下載功能使用 yt-dlp；YouTube 禁止未經授權的下載，請見 [TERMS.md](TERMS.md)。YouTube 與 YouTube Music 是 Google LLC 的商標。
- **Spotify**、**StreetVoice 街聲**：分頁直接顯示官方網站；Windows 預設兩者都有，Android 預設只有街聲。Spotify 是 Spotify AB 的商標，StreetVoice 街聲是其權利人的商標。
- 分頁清單使用各網站提供的原圖示，不裁切、不改色。LML 與上述公司無隸屬或合作關係。

## 說明

本文件依 LML 實際散布的檔案與各元件官方授權整理，GPL 對整體作品的適用範圍等法律問題仍需法律專業確認。若發現遺漏或錯誤，歡迎在 GitHub 回報。
