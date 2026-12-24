'use strict'
// The settings window, opened from the header. Kept on this phone (localStorage).
const settingRow = (page, name, detail = '') =>
  '<button data-a="setting" data-v="' + page + '"><span>' + name + '</span><small class="cut">' + detail + '</small>' + icon('right') + '</button>'
const settingSwitch = (id, name, detail, on) =>
  '<label class="switch settingSwitch"><span>' + name + (detail && '<small>' + detail + '</small>') + '</span><input id="' + id + '" type="checkbox"' + (on ? ' checked' : '') + '></label>'
const keepsCopies = LML.platform !== 'ios'
function showSettings() {
  dialog(
    '設定',
    '<section class="settings"><h3>個人化</h3><label class="settingName"><span>LML 名稱</span><input id="libraryName" maxlength="20" autocomplete="off" placeholder="我" value="' +
      esc(localStorage.libraryName || '') + '"><small></small></label>' +
      settingRow('stage', '歌曲模式外觀', stageLines ? (stagePicture ? '自選背景' : '動態線條') : stagePicture ? '自選背景，線條關閉' : '靜態圖形') +
      '<h3>播放</h3>' + settingSwitch('autoLyrics', '自動找歌詞', '播放、下載或匯入沒有歌詞的歌時，從 LRCLIB 尋找', autoLyricsOn()) +
      (manySites
        ? '<h3>分頁網站</h3>' + settingRow('sites', '網站清單', esc(siteList.map((s) => s.name).join('、')))
        : '') +
      (keepsCopies ? '<h3>曲庫</h3>' + settingRow('backups', '備份與還原') : '') +
      '<h3>說明</h3>' + settingRow('tour', '使用導覽') + settingRow('version', '版本', esc(appVersion || 'v' + releases[0][0])) + settingRow('licences', '授權') + settingRow('terms', '使用條款') + settingRow('github', 'GitHub') + '</section>',
  )
  $('#autoLyrics').onchange = (e) => {
    localStorage.autoLyrics = e.target.checked ? 'on' : 'off'
    if (running) wantLyrics(tracks.get(current), 0)
  }
  const name = $('#libraryName'),
    preview = name.nextElementSibling
  name.oninput = () => {
    localStorage.libraryName = name.value.trim()
    preview.textContent = '首頁顯示「' + libraryTitle() + '」'
    for (const el of $$('.hero h1')) el.textContent = libraryTitle()
  }
  name.oninput()
}
const settingsPages = {
  settings: showSettings,
  stage: stageSettings,
  sites: siteSettings,
  backups: () => backupSettings(),
  tour: () => tourSettings(),
  version: () => showHistory('version'),
  licences: () => showHistory('licences'),
  terms: () => showHistory('terms'),
  github: () => send('openLink', { url: repoUrl }),
}
// ---- Song mode's look. The picture is kept in the page's own storage, small enough to fit there.
let stageLines = localStorage.stageLines !== 'off',
  stagePicture = localStorage.stagePicture || '',
  stageStill = !stageLines
function paintStagePicture() {
  stage.classList.remove('pictured')
  if (!stagePicture) return
  const mine = stagePicture,
    probe = new Image()
  // A picture that cannot be read leaves song mode as it was.
  probe.onload = () => {
    if (mine !== stagePicture) return
    stage.style.setProperty('--picture', 'url("' + mine + '")')
    stage.classList.add('pictured')
  }
  probe.src = mine
}
paintStagePicture()
function keepStagePicture(url) {
  try {
    localStorage.stagePicture = url
  } catch {
    return toast('空間不足，無法儲存圖片')
  }
  stagePicture = url
  paintStagePicture()
  if (modal.open && modal.querySelector('.stageLook')) stageSettings()
}
function stageSettings() {
  const song = tracks.get(current)
  dialog(
    '歌曲模式外觀',
    '<section class="stageLook"><label class="switch"><span>隨音樂震動的線條<small>關閉後，沒有自選背景時保留靜態圖形</small></span><input type="checkbox"' +
      (stageLines ? ' checked' : '') + '></label><h3>背景</h3><div class="stageSample"><img alt="" src="' + (song ? cover(song) : design(4)) +
      '"></div><div class="editorActions"><button class="localImage reset"' + (stagePicture ? '' : ' disabled') +
      '>恢復預設</button><button class="pill choose">選擇圖片</button></div></section>',
    'settings',
  )
  const root = modal.querySelector('.stageLook')
  if (stagePicture) root.querySelector('.stageSample').style.backgroundImage = 'linear-gradient(#05070c9c,#05070c9c),url("' + stagePicture + '")'
  root.querySelector('input').onchange = (e) => {
    stageLines = e.target.checked
    stageStill = !stageLines
    localStorage.stageLines = stageLines ? 'on' : 'off'
  }
  root.querySelector('.reset').onclick = () => keepStagePicture('')
  root.querySelector('.choose').onclick = () => pickPicture(keepStagePicture)
}
function pickPicture(done) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    if (!input.files[0]) return
    try {
      const bmp = await createImageBitmap(input.files[0]),
        scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)),
        canvas = document.createElement('canvas')
      canvas.width = bmp.width * scale
      canvas.height = bmp.height * scale
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
      bmp.close()
      done(canvas.toDataURL('image/jpeg', 0.85))
    } catch {
      toast('無法開啟圖片')
    }
  }
  input.click()
}
// ---- What a song's file is made of; the app answers with audioInfoIn (shared.js).
function showAudio(id) {
  dialog('音訊詳細資訊', '<section class="audioInfo" data-id="' + esc(id) + '"><p class="cut"><b>' + esc(title(tracks.get(id))) + '</b></p><div>正在讀取…</div></section>')
  send('audioInfo', { id })
}
// ---- The tour (tour.js) with this phone's own buttons and gestures.
function phoneTour() {
  const android = LML.platform !== 'ios'
  return [
    {
      id: 'home', name: '首頁與加入音樂',
      steps: [
        ['', '歡迎使用 LML', '你的音樂存在這支手機，沒有網路也能聽。這裡用幾步帶你認識主要功能。'],
        ['#tools .get', '加入音樂', '「下載音樂」可貼上連結，一行一個；「從檔案匯入」加入手機裡的音檔。兩者都能選擇存成單曲、專輯或播放清單。'],
        hasTab && ['#tools .music', '音樂網站', '點一下開啟 ' + homeSite().name + '，按鈕會變成 LML 標誌，再點一次回來。' + (manySites ? '從按鈕往下滑會列出所有網站，再點一下選擇。' : '')],
        ['#tools [data-a=search]', '搜尋', '搜尋自己的歌曲、專輯、藝人與播放清單。'],
        ['#tools .gear', '設定', '曲庫名稱、歌曲模式外觀、自動找歌詞' + (manySites ? '、網站清單' : '') + (keepsCopies ? '、備份與還原' : '') + '，以及這份導覽都在這裡。'],
        android && ['', '和電腦同步', '用 USB 線接上電腦，在電腦版 LML 按「手機同步」，就能把曲庫傳過來，或把手機上的歌傳回去。'],
      ].filter(Boolean),
    },
    {
      id: 'stage', name: '歌曲模式與播放', stage: true,
      steps: [
        ['#stage .scene img', '歌曲模式', '點歌曲會直接進來。點專輯圖可暫停與播放。點旁邊空白處只留下線條，再點一次恢復。'],
        ['#stage .controls', '播放控制', '由左到右是隨機播放、上一首、播放、下一首與循環。循環按一次重複整份清單，再按一次只重複這首。'],
        ['#stage .timeline', '進度', '拖曳可跳到歌曲的任何位置。'],
        ['#stage [data-a=queue]', '播放佇列', '看接下來要播的歌，長按可拖曳調整順序。'],
        ['#stage .volume', 'LML 音量', '點一下靜音。按住會出現旋鈕，轉動即可調整。只影響 LML，不改變手機音量。'],
        ['#stage .stageMore', '更多選項', '加入播放清單、插入下一首' + (manySites ? '、編輯與音訊詳細資訊' : '與編輯') + '都在這裡。'],
        ['#stage > [data-a=back]', '離開歌曲模式', '回到剛才的頁面，音樂不會停。點下方播放列可再進來。'],
      ],
    },
    {
      id: 'lyrics', name: '歌詞', stage: true,
      steps: [
        ['#stage [data-a=lyrics]', '開啟歌詞', '歌詞會隨歌曲捲動，點一句就從那裡播放。右上角可切換全螢幕。'],
        ['#stage [data-a=lyrics]', '找歌詞', '播放、下載或匯入沒有歌詞的歌時，會自動尋找並存檔。可在「設定」關閉。'],
        ['#stage [data-a=lyrics]', '編輯與逐句打點', '按歌詞上方的鉛筆可輸入或匯入 TXT、LRC，再邊聽邊按碼表，記下每一句的時間。'],
      ],
    },
    {
      id: 'edit', name: '改名與整理',
      steps: [
        ['', '編輯歌曲資訊', '在歌曲的「⋯」選「編輯」，可改曲名、藝人、專輯與封面。例如把專輯 A 改成 B，這首歌就會移到 B。'],
        ['', '合併同名項目', '改成已經存在的專輯或藝人名稱，兩邊會合併在一起。只改曲名不會移動歌曲。'],
        ['', '一次整理多首', '在專輯、藝人或全部歌曲頁點勾選圖示，選好歌曲後可一起編輯、加入播放清單或刪除。'],
      ],
    },
  ]
}
// Offered once to someone new, when nothing else is on the screen.
let tourTimer
function tourLater() {
  clearTimeout(tourTimer)
  if (localStorage.tour) return
  if ($('.startupSplash') || modal.open || !stage.hidden || inMusic) return void (tourTimer = setTimeout(tourLater, 1200))
  offerTour(localStorage.newHere === 'yes' || !all.length)
}
