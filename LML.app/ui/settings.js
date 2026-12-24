'use strict'
// The settings window, opened from the header. Kept on this computer (localStorage).
const settingRow = (page, name, detail = '') =>
  '<button data-a="setting" data-v="' + page + '"><span>' + name + '</span><small>' + detail + '</small>' + icon('right') + '</button>'
function showSettings() {
  const eq = Eq.inForce(null)
  dialog(
    '設定',
    '<section class="settings"><h3>個人化</h3><label class="settingName"><span>LML 名稱</span><input id="libraryName" maxlength="20" autocomplete="off" placeholder="我" value="' +
      esc(localStorage.libraryName || '') + '"><small></small></label>' +
      settingRow('stage', '歌曲模式外觀', stageLines ? (stagePicture ? '自選背景' : '動態線條') : stagePicture ? '自選背景，線條關閉' : '靜態圖形') +
      '<h3>播放</h3>' + settingRow('eq', '等化器（EQ）', esc(eq.off ? '關閉' : eq.set.name)) +
      '<label class="switch settingSwitch"><span>自動找歌詞<small>播放、下載或匯入沒有歌詞的歌時，從 LRCLIB 尋找</small></span><input id="autoLyrics" type="checkbox"' + (autoLyricsOn() ? ' checked' : '') + '></label>' +
      '<h3>分頁網站</h3>' + settingRow('sites', '網站清單', esc(siteList.map((s) => s.name).join('、'))) +
      '<h3>曲庫</h3>' + settingRow('backups', '備份與還原') +
      '<h3>說明</h3>' + settingRow('tour', '使用導覽') + settingRow('version', '版本', 'v' + releases[0][0]) + settingRow('licences', '授權') + settingRow('terms', '使用條款') + settingRow('github', 'GitHub') + '</section>',
  )
  $('#autoLyrics').onchange = (e) => {
    localStorage.autoLyrics = e.target.checked ? 'on' : 'off'
    wantLyrics(current, 0)
  }
  const name = $('#libraryName'),
    preview = name.nextElementSibling
  name.oninput = () => {
    localStorage.libraryName = name.value.trim()
    preview.textContent = '首頁顯示「' + libraryTitle() + '」'
    for (const el of $$('.hero h1')) el.textContent = libraryTitle()
  }
  name.oninput()
  name.onchange = () => query.value.trim() || render()
}
const settingsPages = {
  stage: stageSettings,
  eq: () => Eq.open(),
  sites: siteSettings,
  backups: () => backupSettings(),
  tour: () => tourSettings(),
  version: () => showHistory('version'),
  licences: () => showHistory('licences'),
  terms: () => showHistory('terms'),
  // Opens in the browser; the settings stay as they are.
  github: () => send('openLink', { url: repoUrl }),
}
// ---- Song mode's look.
let stageLines = localStorage.stageLines !== 'off',
  stagePicture = localStorage.stagePicture || '',
  stageStill = !stageLines
function paintStagePicture() {
  stage.classList.remove('pictured')
  if (!stagePicture) return
  const mine = stagePicture,
    probe = new Image()
  // A picture that is gone leaves song mode as it was.
  probe.onload = () => {
    if (mine !== stagePicture) return
    stage.style.setProperty('--picture', 'url("' + mine + '")')
    stage.classList.add('pictured')
  }
  probe.src = mine
}
paintStagePicture()
function stagePictureKept(file) {
  localStorage.stagePicture = stagePicture = file
  paintStagePicture()
  if (modal.open && modal.querySelector('.stageLook')) stageSettings()
}
function stageSettings() {
  dialog(
    '歌曲模式外觀',
    '<section class="stageLook"><label class="switch"><span>隨音樂震動的線條<small>關閉後，沒有自選背景時保留靜態圖形</small></span><input type="checkbox"' +
      (stageLines ? ' checked' : '') + '></label><h3>背景</h3><div class="stageSample"' +
      (stagePicture ? ' style="background-image:linear-gradient(#05070c9c,#05070c9c),url(&quot;' + esc(stagePicture) + '&quot;)"' : '') + '><img src="' +
      (current ? esc(songArt(current)) : design(4)) + '"></div><div class="editorActions"><button class="localImage reset"' + (stagePicture ? '' : ' disabled') +
      '>恢復預設</button><button class="pill choose">選擇圖片</button></div></section>',
    'settings',
  )
  const root = modal.querySelector('.stageLook')
  root.querySelector('input').onchange = (e) => {
    stageLines = e.target.checked
    stageStill = !stageLines
    localStorage.stageLines = stageLines ? 'on' : 'off'
  }
  root.querySelector('.reset').onclick = () => send('stagePicture')
  root.querySelector('.choose').onclick = () => pickPicture((image) => send('stagePicture', { image }))
}
function pickPicture(done) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    if (!input.files[0]) return
    try {
      const bmp = await createImageBitmap(input.files[0]),
        scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height)),
        canvas = document.createElement('canvas')
      canvas.width = bmp.width * scale
      canvas.height = bmp.height * scale
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
      bmp.close()
      done(canvas.toDataURL('image/jpeg', 0.88).split(',')[1])
    } catch {
      toast('無法開啟圖片')
    }
  }
  input.click()
}
// ---- What a song's file is made of.
function showAudio(song) {
  dialog('音訊詳細資訊', '<section class="audioInfo" data-id="' + esc(song.file) + '"><p class="cut"><b>' + esc(song.title) + '</b></p><div>正在讀取…</div></section>')
  send('audioInfo', { id: song.file })
}
