'use strict'
// Desktop release notes, newest first. Android has a separate installation code.
const releases = [
  [
    '2.1.5',
    '12-23',
    '設定、等化器與多個音樂網站',
    [
      '頂列新增「設定」：曲庫名稱、歌曲模式外觀、等化器、分頁網站、備份與還原、使用導覽、版本、授權與使用條款。手機版沒有等化器；備份與還原在電腦與 Android。',
      '分頁不限 YouTube Music，也能開啟 Spotify、街聲，或自己加入網站並排序。分頁顯示各網站的官方網頁；歌曲模式與播放列只播放自己的曲庫。滑鼠移到分頁按鈕上會列出所有網站；手機從按鈕往下滑會列出網站，再點一下選擇。手機預設只有 YouTube Music 與街聲；Spotify 需自己加入，Android 版不能在分頁內登入。',
      '電腦版的等化器可為整台電腦、單張專輯或單首歌曲各存多組設定，調整時立即試聽。',
      '電腦與 Android 的曲庫每天自動備份，保留最近 3 份，也能手動備份並一直保留，可隨時還原；音檔不在的歌可以重新下載。歌曲選單新增「音訊詳細資訊」，播放列的曲名旁顯示音質。',
      '點歌曲直接進入歌曲模式，點專輯圖可暫停與播放；在歌曲、專輯、藝人與播放清單上按右鍵等於按「⋯」。暫停時線條平順歸位。',
      '播放沒有歌詞的歌曲時自動尋找並存檔，可在設定關閉。',
      '手機的搜尋改成整頁，輸入時立即列出結果。',
    ],
  ],
  [
    '2.1.4',
    '12-22',
    'YouTube Music 分頁與音量旋鈕',
    [
      '電腦版頂列新增 YouTube Music 按鈕，按下後頁面左移，切到完整的 YouTube Music 網頁；按鈕變成 LML 標誌，再按一次滑回 LML。切回 LML 後網頁保持原狀。',
      'LML 與 YouTube Music 不會同時出聲：一邊開始播放，另一邊自動暫停。在 YouTube Music 分頁按下載，視窗直接出現在網頁上；按搜尋、同步或關於，會先回到 LML。',
      '手機版在「下載」右邊也有同樣的 YouTube Music 按鈕與左右滑動的切換。Android 的返回鍵先回上一個網頁，沒有上一頁時回到 LML；iPhone 從左邊緣往右滑可回上一個網頁。',
      '「關於」新增「使用條款」分頁，說明下載內容的授權要求與使用者責任。',
      '手機歌曲模式的音量條改成音量按鈕：長按彈出環形旋鈕，手指逆時針轉變大聲、順時針變小聲，放開後收回；輕點可靜音或恢復。只調整 LML 的音量，不影響手機音量。',
    ],
  ],
  [
    '2.1.3',
    '12-22',
    '多連結下載與音質標示',
    [
      '下載支援更多網站。只有影片的網站會自動取出音訊。',
      '一次貼多個連結，一行一個，依序下載；選專輯或播放清單時全部放進同一個。失敗的連結會列出，其餘照常完成。',
      '歌曲時間左邊標示音質：有損以灰框標示位元率，無損以藍框標示 CD，88.2kHz 以上以金框標示 Hi-Res。從有損來源轉成無損格式的歌，仍依來源標示。',
      '下載後的曲名整理涵蓋更多寫法，例如「官方MV」「ＭＶ」「中字」「歌詞版」、日韓文標籤、HD／4K、「／」分隔的藝人與結尾的 hashtag；(Live)、(Remix)、[feat. X] 等版本資訊會保留。',
      '「從檔案匯入」改成和下載相同的視窗：先選擇檔案，再選匯入類型、儲存位置與藝人，按「開始匯入」才加入。已在音樂庫的音檔會共用。',
      '下載與匯入時可按「暫停」，按「繼續」接著完成；暫停時進度條停住並轉為灰色。按「取消」可停止，已完成的歌會保留。下載或匯入出錯時，進度條停在當時的位置並轉為紅色。上傳圖片的按鈕依對象寫明「上傳專輯封面」「上傳藝人圖片」等。',
      '手機歌曲模式在播放佇列與歌詞按鈕之間新增音量條，只調整 LML 的音量，不影響手機音量。播放進度條與音量條兩端改為圓角，按住時放大並出現圓點。',
    ],
  ],
  [
    '2.1.2',
    '12-19',
    '找歌詞與播放佇列',
    [
      '下載完成後自動從 LRCLIB 找歌詞（可在下載視窗關閉），歌詞編輯器「…」也能手動找歌詞，先預覽再放入。',
      '播放佇列可長按拖曳排序，新增「插入下一首播放」；佇列播完且未開重複時，接著隨機播放。點歌詞可跳到該句。',
      '歌詞編輯器重新設計工具列：上一步、±0.25 秒、清除時間；只有碼表按鈕會記錄時間。',
      '搜尋不分繁簡與異體字（例如晚／晩、戀／恋），平假名片假名互通。多首歌曲改用藝人、專輯分層編輯，可合併同名藝人。',
      '電腦版與 Android 也能從本機檔案匯入音樂，會讀取檔案內的歌名、藝人、專輯，重複檔案不會重複加入。',
      'USB 同步支援三星「雙開通訊軟體」等多個內部儲存空間，錯誤訊息分清楚原因。手機版點 logo 回首頁。',
    ],
  ],
  [
    '2.1.1',
    '12-17',
    '資料安全與播放穩定',
    [
      '儲存前檢查歌曲引用，寫入失敗會復原；同步中斷或手機殘留不完整檔案時可安全重新同步。',
      'USB 同步正確辨識內部儲存與 SD 卡，傳送前檢查缺檔與剩餘空間。下載轉檔不再鎖住曲庫。',
      '刪除音源時若無法移至資源回收筒，會先詢問再刪除。',
      'Android 改善背景播放、通知按鈕與深色模式切換；iPhone 支援來電後恢復、拔耳機暫停與鎖定畫面進度。',
      '歌詞 LRC 時間位移方向修正，支援同時間雙語歌詞，切歌時保留編輯中的歌詞，復原可連續使用。',
      '釘選順序與曲庫順序分開，取消釘選即恢復原排序。',
    ],
  ],
  [
    '2.1.0',
    '12-17',
    '曲庫整理與逐句歌詞',
    [
      '曲庫升級至 SQLite，保留歌單與曲序。同步比對採固定欄位順序，避免欄位排列造成誤判。',
      '首頁每類可釘選三項。搜尋分為歌曲、藝人、專輯與播放清單，歌曲選單可直接前往藝人或專輯。',
      '從歌曲選單統一編輯名稱與封面，可批次移動歌曲到其他藝人或專輯。歌曲模式點空白處可隱藏封面。',
      '歌詞支援碼表打點、整批提前 0.25 秒、多行貼上、復原、TXT 與 LRC 匯入及 LRC 匯出。',
      'USB 同步改為直接選取，顯示差異與新增音源數。改善歌單順序比對及重複傳輸。',
      '新增下載進度和 Android 首次示範曲庫載入畫面，改善 Opus 封裝與實體音源刪除。',
    ],
  ],
  [
    '2.0.1',
    '12-16',
    '曲庫瀏覽與同步改善',
    [
      '專輯與藝人新增「全部」總覽，藝人資訊改為直排，重新掃描移至隨機播放旁。',
      '同步可跨分類全選新增項目，自動標示佇列已涵蓋的歌曲。改用有效曲庫內容比對，分別提示變更來源。',
      '播放時點選歌詞即可逐句打點。改善小窗切換閃爍、播放列游標和手機沉浸動畫。',
      'Android 修復下載元件連結，新增下載診斷、曲庫自動建置與封面相簿排除。',
    ],
  ],
  [
    '2.0.0',
    '12-16',
    '雙向同步與歌詞播放',
    [
      '在電腦比對兩端曲庫，將歌曲、專輯和播放清單加入雙向佇列，一次傳送。手機 App 可單獨更新。',
      '匯入 TXT 後可邊聽邊逐句標記時間。手動捲動時暫停跟隨，按「回到時間」恢復。',
      '歌詞支援全螢幕、手動輸入時間、清除時間與整篇儲存。播放時高亮當前行，長句可自動折行。',
      '播放列空白處可進入歌曲模式。統一首頁播放鍵寬度，藝人歌曲按最新加入排序。',
      '同步視窗固定雙側佇列，傳輸時驗證音檔與索引，支援歌詞和歌單更新，完成後重新載入曲庫。',
      '手機將歌曲模式與沉浸模式分開，支援橫向播放、背景停算與點 Logo 查看版本。',
      '首頁改用全寬立體波浪，更新 Logo 與圖示。歌曲模式可直接前往藝人和專輯。',
      '手機可貼上 YouTube Music 連結下載歌曲、專輯或播放清單，支援本機封面與沉浸模式。網頁版可試聽 LML Preview 示範專輯。',
    ],
  ],
  [
    '1.4.4',
    '12-15',
    '藝人管理',
    [
      '在藝人頁面更改名稱，歌曲、專輯與藝人封面會一起更新。',
      '刪除藝人時可以保留專輯和音源，或確認共用歌曲的影響後一併刪除。',
      '藝人頁面的選取按鈕移至「歌曲」標題列，位於「只顯示單曲」左側。',
    ],
  ],
  [
    '1.4.3',
    '12-15',
    '音樂庫初始化與共用介面',
    ['首次啟動可從空白音樂庫開始，桌面與手機共用圖示、原創封面和音樂視覺效果。'],
  ],
  [
    '1.4.2',
    '12-15',
    '關於按鈕與鍵盤操作',
    [
      '修正關閉「關於」後，滑鼠已移開但按鈕仍停留在 Logo 旁的問題。',
      '移除 Esc 快捷操作。關閉視窗、離開沉浸播放和結束選取都可使用畫面上的按鈕。',
    ],
  ],
  [
    '1.4.1',
    '12-15',
    '播放操作與沉浸小窗',
    [
      '播放鍵會隨模式切換為「播放」或「隨機播放」。專輯、藝人和播放清單的更多選項統一放在最右側。',
      '全部歌曲與清單選歌視窗優先顯示新歌。播放清單用 ＋ 選歌，單曲循環改用帶數字 1 的圖示。',
      '小窗右上角新增返回箭頭。從工作列還原時，滑鼠沒有移入就不顯示控制列。',
      '將滑鼠移到左上角 Logo 即可開啟「關於」，查看歷次更新。手機點歌後直接進入沉浸播放。',
    ],
  ],
  [
    '1.4.0',
    '12-15',
    '手機與電腦的音樂庫操作',
    [
      '手機改用實際播放順序顯示佇列，洗牌後能切回原順序。補上藝人專輯、歌曲多選、長按排序、快速播放與原創封面。',
      '移除手機獨立單曲頁和本機圖片上傳。兩端不再顯示專輯年份及總播放時間。',
    ],
  ],
  [
    '1.3.1',
    '12-15',
    '手機沉浸播放',
    ['手機沿用電腦的 Logo、圖示、首頁波形和光環動畫。切到背景、鎖屏或畫面不顯示動畫時停止分析音訊。'],
  ],
  [
    '1.3.0',
    '12-15',
    'USB 同步與離線播放',
    [
      '下載按鈕旁新增手機同步，可配對後自動傳輸、補傳中斷的檔案並提供新版 APK。',
      '歌曲從電腦傳到手機。播放清單、專輯編排與封面依兩台裝置的最後修改時間同步，支援備份與還原。',
      '推出 Android 離線播放器，支援背景播放、鎖定畫面及耳機控制。',
    ],
  ],
  [
    '1.2.7',
    '12-15',
    '小窗控制列',
    ['加入同步音量與靜音控制。上一首、播放、下一首和音量集中在頂部半透明控制列，移開滑鼠後自動隱藏。'],
  ],
  [
    '1.2.6',
    '12-15',
    '音樂庫排序與捲動',
    [
      '專輯以最新加入優先，藝人依歌曲數量排列。內容與彈窗使用可拖曳的細捲軸。',
      '移除獨立單曲頁。下載單曲後前往全部歌曲並定位新歌。',
    ],
  ],
  [
    '1.2.5',
    '12-15',
    '首頁動態波形',
    ['首頁改成兩層彩色細線波浪，沿用原創封面配色，與沉浸播放共用頻段和鼓點反應。'],
  ],
  [
    '1.2.4',
    '12-14',
    '大鼓與頻段反應',
    ['加強各頻段的線條起伏。整體縮放以大鼓低頻衝擊為主，減少持續低音、小鼓及鈸造成的誤觸。'],
  ],
  [
    '1.2.3',
    '12-14',
    '光環與節奏',
    ['沉浸播放與六款原創封面改用細線光環。12 個頻段各自帶動線條，鼓點重音帶動整體縮放。'],
  ],
  [
    '1.2.2',
    '12-14',
    '置頂小窗與進度控制',
    ['小窗新增專輯縮圖、常駐進度條、拖曳定位及滑鼠移入控制。記住上次位置，切歌時更換配色與圖形。'],
  ],
  [
    '1.2.1',
    '12-14',
    '沉浸小窗',
    ['新增可拖曳的圓角置頂小窗，可在不中斷播放的情況下切回主視窗。沉浸背景開始跟隨音樂頻率變化。'],
  ],
  [
    '1.2.0',
    '12-14',
    '全部歌曲與藝人篩選',
    ['首頁新增三欄式全部歌曲。藝人頁可只顯示單曲，播放與全選範圍跟著篩選結果變更。'],
  ],
  [
    '1.1.7',
    '12-14',
    'LML 圖示與字標',
    [
      '更新寬體字標與薄荷綠幾何圖案，統一 45° 斜線、間距及圖形比例。同步更新執行檔圖示並修正 Windows 圖示快取。',
    ],
  ],
  [
    '1.1.6',
    '12-14',
    '播放模式與導覽',
    ['隨機鍵改為先切換模式，再按播放開始。統一「藝人」用語，返回鍵改為浮動膠囊，選取鍵改用圓形勾選圖示。'],
  ],
  [
    '1.1.5',
    '12-14',
    '歌曲多選',
    ['新增全選、全取消、批次加入或移出清單、建立清單、編輯歌名與刪除音源。播放清單封面也可從電腦上傳。'],
  ],
  ['1.1.4', '12-14', '封面編輯', ['藝人、專輯及歌曲可選六款原創封面，或從電腦上傳圖片。支援先預覽再儲存。']],
  [
    '1.1.3',
    '12-14',
    '下載進度與 Opus',
    [
      '自動最佳模式保留 Opus 音訊，將相容的 WebM 音檔重新封裝。批次下載會跳過無法取得的歌曲，顯示曲目進度、百分比及跳過數量。',
    ],
  ],
  ['1.1.2', '12-14', '專輯刪除', ['刪除專輯時可選擇保留音源或一併移除，確認前列出受影響的項目。']],
  [
    '1.1.1',
    '12-14',
    '多螢幕與快捷選單',
    [
      '視窗在滑鼠所在螢幕開啟並正確還原。更多選單就近展開，修正藝人頭像裁切與搜尋框焦點。下載單曲可指定藝人。',
    ],
  ],
  [
    '1.1.0',
    '12-14',
    '藝人頁面與音樂管理',
    [
      '首頁新增藝人入口，可從歌名下方進入藝人頁查看專輯和歌曲。保留專輯原有曲序並隱藏編號。',
      '歌曲選單支援編輯、加入清單與刪除音源。播放清單可更名、刪除及拖曳排序。',
    ],
  ],
  [
    '1.0.2',
    '12-13',
    '共用音源',
    ['每首歌曲使用獨立 ID。專輯與播放清單共用音檔，音源、封面和音樂庫索引分開儲存。'],
  ],
  [
    '1.0.1',
    '12-13',
    '集中管理下載',
    ['既有音樂與新下載內容統一放入 Music 資料夾，依專輯、播放清單及單曲管理。'],
  ],
  [
    '1.0.0',
    '12-13',
    'LML 首版',
    [
      '推出 Windows 離線音樂庫，支援搜尋、順播、隨機、循環、自訂播放清單與沉浸播放。',
      '整合 YouTube Music 連結下載、格式選擇與音訊處理工具。',
    ],
  ],
]
// The About page, shared by the desktop dialog and the phone apps: a version tab (version,
// GitHub link and release notes) and a licence tab (LML's own terms and the third-party
// components this platform ships, from licenses.js).
const repoUrl = 'https://github.com/tp6xu4jo3/LML-LocalMusicLibrary'
function aboutPlatform() {
  if (typeof LML === 'undefined') return 'windows'
  return LML.platform === 'ios' ? 'ios' : 'android'
}
function aboutLink(label, url) {
  return '<button type="button" class="aboutLink" data-url="' + esc(url) + '">' + esc(label) + '</button>'
}
function aboutVersion(version) {
  const notes = releases
    .map(
      ([v, date, title, lines], i) =>
        // The newest release is open; older ones fold so the page stays short on a phone.
        '<details class="release"' + (i === 0 ? ' open' : '') + '><summary><div class="releaseMeta"><strong>v' +
        esc(v) +
        '</strong>' +
        (i === 0 ? '<span>目前版本</span>' : '') +
        '<time>2026 / ' +
        date.replace('-', ' / ') +
        '</time></div><h3>' +
        esc(title) +
        '</h3></summary><ul>' +
        lines.map((s) => '<li>' + esc(s) + '</li>').join('') +
        '</ul></details>',
    )
    .join('')
  return (
    '<div class="aboutHead"><div><b>Local Music Library</b><small>' + esc(version) + '</small></div>' +
    aboutLink('GitHub', repoUrl) + '</div>' +
    '<div class="history"><div class="historyTitle">版本紀錄</div>' + notes + '</div>'
  )
}
function aboutLicences(platform) {
  const item = (name, detail, files, extra = '') =>
    '<details class="licence" data-files="' + esc(files.join('|')) + '"><summary><b>' + esc(name) +
    '</b><small>' + esc(detail) + '</small></summary>' + extra + (files.length ? '<pre></pre>' : '') + '</details>'
  const own = item('LML', 'LML 自有部分 · 個人非商業使用與學術研究', ['LICENSE'],
    '<p>LML 的非商業限制只適用於 LML 自有部分；以下第三方元件依其各自的條款使用。</p>')
  const parts = (licenseData.components[platform] || []).map((c) =>
    item(
      c.name,
      [c.version !== '—' && c.version, c.licence].filter(Boolean).join(' · '),
      c.files,
      '<p>' + esc(c.way) + '</p>' +
        (c.links.length ? '<div class="licenceLinks">' + c.links.map((l) => aboutLink(l.label, l.url)).join('') + '</div>' : ''),
    ),
  )
  return (
    '<div class="licences">' + own + '<div class="historyTitle">第三方元件</div>' + parts.join('') +
    '<p class="licenceNote">GPL 元件的原始碼來源、執行時下載的元件與完整說明，見 ' +
    aboutLink('THIRD_PARTY_LICENSES.md', repoUrl + '/blob/main/THIRD_PARTY_LICENSES.md') + '</p></div>'
  )
}
// A line of the terms, with its links to the web.
function aboutText(s) {
  return esc(s).replace(/\[([^\]]+)\]\((https:[^)]+)\)/g, '<button type="button" class="textLink" data-url="$2">$1</button>')
}
// TERMS.md: a title, "## " headings and plain paragraphs, one block per blank line.
function aboutTerms() {
  const blocks = licenseData.terms.split(/\r?\n\s*\n/).slice(1)
  return (
    '<div class="terms">' +
    blocks.map((b) => (b.startsWith('## ') ? '<h3>' + esc(b.slice(3).trim()) + '</h3>' : '<p>' + aboutText(b.trim()) + '</p>')).join('') +
    '</div>'
  )
}
// open(url) hands a link to the platform, which opens it in the browser.
function wireAbout(root, version, open, page) {
  const pane = root.querySelector('.aboutPane')
  pane.innerHTML = page === 'version' ? aboutVersion(version) : page === 'terms' ? aboutTerms() : aboutLicences(aboutPlatform())
  // Full texts are long, so each one is filled in only when its entry is opened.
  pane.querySelectorAll('details.licence').forEach((d) =>
    d.addEventListener('toggle', () => {
      const pre = d.querySelector('pre')
      if (d.open && pre && !pre.textContent)
        pre.textContent = d.dataset.files.split('|').map((f) => licenseData.texts[f] || '').join('\n\n' + '─'.repeat(24) + '\n\n')
    }),
  )
  pane.addEventListener('click', (e) => {
    const link = e.target.closest('[data-url]')
    if (link) open(link.dataset.url)
  })
}
// Each is a settings page of its own, and the download window links to the terms.
const aboutPages = { version: '版本', licences: '授權', terms: '使用條款' }
function showHistory(page = 'version', back = 'settings') {
  dialog(aboutPages[page], '<div class="about"><div class="aboutPane"></div></div>', back)
  wireAbout(modal, (typeof LML !== 'undefined' && appVersion) || 'v' + releases[0][0], (url) => send('openLink', { url }), page)
  modal.scrollTop = 0
}
