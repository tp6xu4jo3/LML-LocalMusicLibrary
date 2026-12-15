<p align="center"><img src="docs/logo.svg" width="320" alt="LML"></p>

<h1 align="center">LML · Local Music Library</h1>

<p align="center">把音樂收藏在自己的裝置上。管理歌曲、編排歌單，跟著節奏看光影與歌詞流動。</p>

<p align="center">
<a href="https://tp6xu4jo3.github.io/LML-LocalMusicLibrary/">線上試聽</a>　·　
<a href="https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML-Setup.exe">下載 Windows 版</a>　·　
<a href="https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML.apk">下載 Android 版</a>
</p>

## 開始使用

**Windows**　從桌面啟動 LML，點「下載」並貼上 YouTube 或 YouTube Music 連結。LML 使用 [yt-dlp](https://github.com/yt-dlp/yt-dlp) 下載歌曲、專輯和播放清單，首次使用時請依提示安裝下載元件。

**Android**　開啟 APK 安裝，在手機內部儲存空間的 Music 下建立並選取 LML 資料夾。首次使用空白曲庫時會連網下載示範專輯，約 31 MB。點「下載」貼上 YouTube 或 YouTube Music 連結，即可使用 yt-dlp 下載。首次使用會連網準備元件，請保持 App 開啟。自動最佳約需 62 MB，指定轉檔格式另需約 139 MB。

兩個平台都可選擇單曲、專輯或播放清單，指定音訊格式，並加入現有專輯或歌單。

## 播放與整理

- **音樂庫**　從專輯、藝人或搜尋找到歌曲。點勾選按鈕批次加入播放清單，長按或拖曳調整順序。從「⋯」更換封面。
- **歌曲模式**　點播放列展開，點藝人或專輯名稱前往對應頁面。手機輕點空白處進入沉浸模式，再點一次返回。電腦可切換沉浸小窗。
- **歌詞**　點歌詞圖示，再點鉛筆逐行輸入或匯入 TXT。選取一行後拖動進度條，或輸入分秒。每行都設定時間即可自動跟唱，也可全部留空。編輯時可播放或暫停，完成後按「儲存」。捲動歌詞後點「回到時間」可繼續跟隨。
- **雙向傳輸**　用 USB 連接一台 Android 手機，解鎖後選「傳輸檔案」。在電腦按「同步」，從任一側選取歌曲、專輯或播放清單，加入佇列後按「同步」。傳輸期間請勿編輯曲庫。完成後手機在前景會自動刷新。
- **更新手機**　在電腦同步視窗按「更新手機 App」，再到手機的 Music/LML/Updates 開啟 APK 確認安裝。

## 使用範圍

LML 免費提供個人非商業使用與學術研究，禁止商業使用。請只下載與使用取得授權的內容。

示範專輯 **LML Preview** 收錄 Kevin MacLeod 的 11 首作品，原作者在各曲說明中標示為公有領域。[查看曲目與原始來源](docs/sample/album.json)。第三方音樂與元件依其各自條款使用。

Android 下載功能採用 [yt-dlp](https://github.com/yt-dlp/yt-dlp)、[youtubedl-android 的原生元件](https://github.com/yausername/youtubedl-android)、[Python](https://www.python.org/)、[QuickJS](https://bellard.org/quickjs/) 與 [FFmpeg](https://ffmpeg.org/)。LML 的非商業限制僅適用於 LML 自有部分。
