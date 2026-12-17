<p align="center"><img src="docs/logo.svg" width="320" alt="LML"></p>

<h1 align="center">LML · Local Music Library</h1>

<p align="center">把音樂收藏在自己的裝置上。管理歌曲、編排歌單，跟著節奏看光影與歌詞流動。</p>

<p align="center">
<a href="https://tp6xu4jo3.github.io/LML-LocalMusicLibrary/">線上試聽</a>　·　
<a href="https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML-Setup.exe">下載 Windows 版</a>　·　
<a href="https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML.apk">下載 Android 版</a>　·　
<a href="https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML.ipa">下載 iOS 版</a>
</p>

## 關於 LML

本專案以**學術研究**為目的，探索本機音樂管理、跨裝置同步與聲音視覺化。可免費下載，限個人非商業使用與學術研究。

## 快速開始

| 平台 | 第一次使用 |
| --- | --- |
| Windows | 執行 `LML-Setup.exe` 安裝，從桌面開啟 LML。安裝包內含示範專輯。 |
| Android | 安裝 `LML.apk`，開啟後授權內部儲存空間的 **Music**。LML 會沿用或建立 `Music/LML`，也可直接選取既有 LML 資料夾。空白曲庫首次啟動會下載約 31 MB 的示範專輯。 |
| 網頁預覽 | 點選上方「線上試聽」體驗桌面操作。使用示範曲庫，操作不會寫入本機。 |

## iPhone 安裝（Windows）

[下載 LML.ipa](https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest/download/LML.ipa) · [查看建置結果](https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/actions/workflows/ios.yml)

使用免費 Apple 帳號即可安裝。首次設定需要 Windows 電腦和 USB 線，之後可直接在 iPhone 上續簽。

### 安裝 SideStore 與 LML

1. **準備裝置**　在 Windows 安裝 [iTunes](https://apps.microsoft.com/detail/9pb2mz1zmb1s) 和 [iloader](https://github.com/nab138/iloader/releases/latest)（選 Windows MSI）。在 iPhone 連上 Wi-Fi，從 App Store 安裝 **LocalDevVPN**。
2. **接線安裝**　用 USB 連接 iPhone，解鎖並點「信任」。開啟 iloader，登入 Apple 帳號，選取你的 iPhone，按 **Install SideStore (Stable)**。
3. **信任開發者**　在 iPhone 前往「設定 → 一般 → VPN 與裝置管理」，選擇自己的 Apple 帳號並信任。再到「設定 → 隱私權與安全性 → 開發者模式」開啟，依提示重新啟動並確認。
4. **首次續簽**　打開 LocalDevVPN，按 **Connect** 並允許加入 VPN 設定。開啟 SideStore，登入與 iloader 相同的帳號，在 **My Apps** 點 SideStore 旁的 **7 DAYS**。成功後即可拔線。
5. **安裝 LML**　保持 Wi-Fi 和 LocalDevVPN 連線，用 Safari 將上方的 `LML.ipa` 下載到「檔案」。在 SideStore 的 **My Apps → ＋** 選取該檔案。日後更新時，使用相同帳號覆蓋安裝即可。

[SideStore 安裝前準備](https://docs.sidestore.io/docs/installation/prerequisites) · [官方安裝教學](https://docs.sidestore.io/docs/installation/install)

### 設定自動續簽

免費簽署有效期為 **7 天**。建議設定每天自動執行一次，選擇手機通常會連上 Wi-Fi 的時段，電腦可以關機。

1. 在 iPhone 開啟「捷徑 → 自動化 → ＋ → 特定時間」，選擇「每天」和「立即執行」，再新增空白自動化操作。
2. 依序加入下列動作。等待時間可依網路速度調整。

   | 順序 | 捷徑動作 |
   | --- | --- |
   | 1 | 設定 VPN → 連接 LocalDevVPN |
   | 2 | 等待 5 秒 |
   | 3 | 搜尋 SideStore → **Refresh All Apps** |
   | 4 | 等待 30 秒 |
   | 5 | 設定 VPN → 中斷 LocalDevVPN |

3. 儲存後手動執行一次，允許必要權限，再到 **My Apps** 確認 SideStore 和 LML 的剩餘天數。

**若自動續簽失敗**，請在到期前連上 Wi-Fi、開啟 LocalDevVPN，再到 SideStore 的 **My Apps → Refresh All** 手動續簽。若 SideStore 已過期無法開啟，請重新接線用 iloader 安裝 SideStore。

### iPhone 音樂下載

iPhone 的「下載」可選擇從「檔案」匯入，或用內建 yt-dlp 處理公開的 YouTube Music 單曲、專輯、播放清單。下載時請保持 App 開啟。iOS 使用 M4A，尚未支援 Android 的 USB 傳輸與全格式轉檔。部分連結可能受平台限制。

## 下載與整理

1. 在首頁按「下載」，貼上 YouTube Music 或 YouTube 連結。各平台使用 [yt-dlp](https://github.com/yt-dlp/yt-dlp)。
2. 選擇單曲、專輯或播放清單，指定格式與儲存位置。首次下載請保持連線並依畫面提示準備元件。Android 自動最佳約需 62 MB，轉檔時另需約 139 MB。
3. 從「全部」瀏覽專輯、藝人或播放清單。點各列圖釘選最多三項，按勾確認。長按卡片或清單內歌曲可排序。首頁隨機播放旁的重新整理按鈕可重新讀取曲庫。
4. 用勾選按鈕批次加入歌單，或在歌單內按「＋」挑歌。拖曳調整順序，從「⋯」→「編輯」修改名稱與封面。
5. 搜尋結果只顯示有符合項目的分類。編輯單首或多首歌曲的藝人與專輯，可移入同名分類或建立新分類，移空的分類會自動移除。

## 播放與歌詞

- **歌曲模式**　點播放列展開，點藝人或專輯名稱跳轉。手機輕點空白處進入沉浸模式，再點一次返回。電腦點空白處可隱藏或顯示封面，也可切換小窗，按右上角斜箭頭還原。
- **逐句計時**　點歌詞圖示，再點鉛筆。逐行輸入或匯入 TXT、LRC，每行一句。按播放，聽到每句開頭時點該行碼表或時間欄即可記錄時間，點文字可編輯。
- **校對**　選取一行後拖動進度條微調，或直接修改左側分秒。全部計時或全部留空後按「儲存」。用「-0.25s」將全部時間提前四分之一秒，Ctrl+Z 復原，可匯出 LRC。手動捲動會暫停跟隨，點「回到時間」恢復。

## USB 雙向同步

1. 連接一台已解鎖的 Android 手機，USB 模式選「傳輸檔案」。在電腦首頁按「同步」。
2. 左側為電腦、右側為手機。跨分類挑選，或按「選取所有新增」。專輯和歌單已包含的歌曲會自動標示。
3. 展開差異檢查兩側項目，確認下方新增音源數，再按「同步」。同一項目內容不同時，只選要送出的那一側並確認更新。傳輸中請勿拔線或編輯曲庫。
4. 完成後回到手機 App，前景會自動刷新。若提示曲庫已變更，等下載或編輯結束後再重新比對。

**更新手機**　在電腦首頁按「同步」後選「更新手機 App」，再到手機的 `Music/LML/Updates` 開啟 APK 完成安裝。

## 使用範圍

LML 免費提供個人非商業使用與學術研究，禁止商業使用。請只下載與使用取得授權的內容。

示範專輯 **LML Preview** 收錄 Kevin MacLeod 的 11 首作品，原作者在各曲說明中標示為公有領域。[查看曲目與原始來源](docs/sample/album.json)。第三方音樂與元件依其各自條款使用。

iOS 內含 [Python Apple Support](https://github.com/beeware/Python-Apple-support)、[certifi](https://github.com/certifi/python-certifi) 和 [yt-dlp](https://github.com/yt-dlp/yt-dlp)。

Android 下載功能採用 [yt-dlp](https://github.com/yt-dlp/yt-dlp)、[youtubedl-android 的原生元件](https://github.com/yausername/youtubedl-android)、[Python](https://www.python.org/)、[QuickJS](https://bellard.org/quickjs/) 與 [FFmpeg](https://ffmpeg.org/)。LML 的非商業限制僅適用於 LML 自有部分。
