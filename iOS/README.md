# LML for iOS

使用 GitHub Actions 的 **iOS IPA** 工作流程，或在已安裝 Xcode、Homebrew 的 Mac 於此目錄執行 `bash build.sh`。產物為供個人側載的 `LML.ipa`，安裝與簽署教學見 [Releases](https://github.com/tp6xu4jo3/LML-LocalMusicLibrary/releases/latest) 頁面的 iPhone 段落。

使用 [Python Apple Support](https://github.com/beeware/Python-Apple-support) 與 [yt-dlp](https://github.com/yt-dlp/yt-dlp)。Python 在裝置內執行，僅請求原生 M4A 音訊。音源及 SQLite 曲庫存於 App 私有資料夾，解除安裝會移除資料。
