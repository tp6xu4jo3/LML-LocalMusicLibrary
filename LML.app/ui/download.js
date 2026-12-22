'use strict'
// One window for both ways in: a link to download, or files picked on this device (files=true).
// Files have no format choice; they are kept as they are.
let pickedFiles = []
// Links typed before the terms were opened from this window; they return with the next one.
let linkDraft = ''
function keepLinks() {
  linkDraft = $('#link')?.value || ''
}
function downloads(files = false) {
  const { albums, lists } = downloadCollections()
  if (files) pickedFiles = []
  showDownload(
    files ? '從檔案匯入' : '下載音樂',
    '<fieldset ' +
      (busy ? 'disabled' : '') +
      '>' +
      (files
        ? '<small>檔案</small><div class="pickFiles"><button type="button" class="pill" data-a="pickFiles">' + icon('folder') +
          '選擇檔案</button><span id="picked">尚未選擇檔案</span></div>'
        : '<small>連結 · 「<button type="button" class="termsLink" data-a="terms">使用條款</button>」</small><textarea id="link" rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="貼上 yt-dlp 支援的連結&#10;請只下載已取得授權的內容&#10;一行一個，可一次貼多個"></textarea><small id="linkNote" class="linkNote"></small>') +
      '<small>' + (files ? '匯入類型' : '下載類型') + '</small><select id="kind"><option value="Singles">單一歌曲</option><option value="Albums">專輯</option><option value="Playlists">播放清單</option></select><div id="destination"></div>' +
      (files
        ? ''
        : '<small>音訊格式</small><select id="format">' +
          ['best', 'opus', 'mp3', 'm4a', 'wav', 'flac', 'aac', 'alac', 'vorbis']
            .map((f) => '<option value="' + f + '">' + (f === 'best' ? '自動最佳' : f.toUpperCase()) + '</option>')
            .join('') +
          '</select>') +
      '<small id="path"></small><label class="autoLyrics"><input type="checkbox" id="autoLyrics"' + (autoLyricsOn() ? ' checked' : '') +
      '>' + (files ? '匯入' : '下載') + '完成後自動找歌詞（LRCLIB）</label></fieldset><p id="status"></p><progress id="downloadProgressBar" max="100" hidden></progress><button class="pill" data-a="' +
      (files ? 'importStart' : 'fetch') + '" ' +
      (busy ? 'disabled' : '') +
      '>' +
      icon('download') +
      (files ? '開始匯入' : '開始下載') + '</button><div class="runActions" hidden><button class="pill danger" data-a="cancelDownload">取消</button><button class="pill pauseDownload" data-a="pauseDownload"></button></div>',
  )
  $('#status').textContent = pausedText(downloadState)
  $('#autoLyrics').onchange = (e) => localStorage.setItem('autoLyrics', e.target.checked ? 'on' : 'off')
  if (busy) {
    $('#downloadProgressBar').hidden = false
    $('dialog fieldset').hidden = true
    modal.querySelectorAll('[data-a=fetch],[data-a=importStart]').forEach((b) => (b.hidden = true))
  }
  showPause()
  $('#kind').onchange = () => {
    const kind = $('#kind').value,
      items = kind === 'Albums' ? albums : lists
    const empty = files
      ? kind === 'Albums' ? '若名稱留空，依檔案標籤的專輯分組' : '若名稱留空，存為「匯入的歌曲」'
      : '若名稱留空即使用來源'
    $('#destination').innerHTML =
      kind === 'Singles'
        ? ''
        : '<small>儲存至</small><select id="folder"><option value="">自動建立或加入同名項目</option>' +
          items.map((a, i) => '<option value="' + i + '">' + esc(a.title) + '</option>').join('') +
          '</select><input id="custom" placeholder="填入' + (kind === 'Albums' ? '專輯' : '播放清單') + '名稱 ' + empty + '" maxlength="65">'
    if (kind !== 'Playlists')
      $('#destination').insertAdjacentHTML(
        'beforeend',
        '<small>' +
          (kind === 'Singles' ? '歌曲藝人' : '專輯藝人') +
          '</small><input id="albumArtist" maxlength="120" placeholder="' + (files ? '留空時使用檔案標籤的藝人' : '留空時使用來源藝人') + '">' +
          (kind === 'Singles'
            ? '<small class="artistNote">若音源已存在，填寫藝人會同步更新共用歌曲。</small>'
            : ''),
      )
    const update = () => {
      if (!files) linkNote()
      const i = $('#folder')?.value
      if ($('#custom')) $('#custom').hidden = i !== ''
      if (kind === 'Albums') {
        $('#albumArtist').value = items[i]?.artist || ''
        $('#albumArtist').readOnly = !!items[i]
      }
      $('#path').textContent = files ? 'Music / Audio　·　保留原檔，已在音樂庫的檔案會共用' : 'Music / Audio　·　已有音源會共用，保留原格式'
    }
    if ($('#folder')) {
      $('#folder').onchange = update
      $('#custom').oninput = update
    }
    update()
  }
  $('#kind').onchange()
  if (files) return
  $('#link').value = linkDraft
  linkDraft = ''
  linkNote()
  $('#link').oninput = linkNote
  $('#link').focus()
}
// The platform answers "pickFiles" with the names of the files it now holds for the import.
function filesPicked(names) {
  pickedFiles = names || []
  const out = $('#picked')
  if (!out) return
  out.textContent = pickedFiles.length
    ? '已選 ' + pickedFiles.length + ' 個檔案：' + pickedFiles.slice(0, 3).join('、') + (pickedFiles.length > 3 ? '…' : '')
    : '尚未選擇檔案'
  out.title = pickedFiles.join('\n')
  if (pickedFiles.length) $('#status').textContent = ''
}
// Where the songs go and whose they are; the same fields for a download and an import.
function downloadTarget() {
  const { albums, lists } = downloadCollections()
  const kind = $('#kind').value,
    i = $('#folder')?.value,
    existing = i !== undefined && i !== '' ? (kind === 'Albums' ? albums : lists)[i] : null
  return {
    kind,
    target: existing?.id || '',
    folder: existing?.title || $('#custom')?.value.trim() || '',
    artist: $('#albumArtist')?.value.trim() || '',
  }
}
// Pause: the platform holds the running download or import and answers with downloadPausedChanged.
// Cancel: it stops, keeps the songs already finished and reports done as usual.
// While something runs, cancel and pause stand side by side where the start button was.
let downloadPaused = false,
  downloadCancelling = false
function pausedText(text) {
  if (!busy) return text
  return downloadCancelling ? '正在取消 · ' + text : downloadPaused ? '已暫停 · ' + text : text
}
function showPause() {
  const row = modal.open && modal.querySelector('.runActions')
  if (row) {
    row.hidden = !busy
    const pause = row.querySelector('[data-a=pauseDownload]'),
      cancel = row.querySelector('[data-a=cancelDownload]')
    pause.innerHTML = icon(downloadPaused ? 'play' : 'pause') + (downloadPaused ? '繼續' : '暫停')
    pause.disabled = cancel.disabled = downloadCancelling
    cancel.textContent = downloadCancelling ? '正在取消…' : '取消'
  }
  const bar = $('#downloadProgressBar')
  if (!bar) return
  const paused = busy && (downloadPaused || downloadCancelling)
  bar.classList.toggle('paused', paused)
  // A bar with no value can only keep moving, so a paused one gets the value 0 until progress comes in.
  if (paused && !bar.hasAttribute('value')) bar.value = 0
}
function togglePause() {
  if (busy) send('pauseDownload', { mode: downloadPaused ? 'resume' : 'pause' })
}
function cancelDownload() {
  if (!busy || downloadCancelling) return
  downloadCancelling = true
  send('cancelDownload')
  if ($('#status')) $('#status').textContent = pausedText(downloadState)
  showPause()
}
function downloadPausedChanged(on) {
  downloadPaused = !!on && busy
  if ($('#status')) $('#status').textContent = pausedText(downloadState)
  showPause()
}
function startProgress(text) {
  $('dialog fieldset').disabled = true
  busy = true
  downloadPaused = downloadCancelling = false
  modal.querySelectorAll('[data-a=fetch],[data-a=importStart]').forEach((b) => (b.hidden = b.disabled = true))
  $('#status').textContent = downloadState = text
  $('#downloadProgressBar').hidden = false
  $('#downloadProgressBar').classList.remove('failed', 'cancelled')
  $('#downloadProgressBar').removeAttribute('value')
  showPause()
}
function submitImport() {
  if (!pickedFiles.length) {
    $('#status').textContent = '請先選擇檔案'
    return
  }
  startProgress('正在匯入 ' + pickedFiles.length + ' 個檔案…')
  send('importFiles', downloadTarget())
}
function downloadLinks() {
  return [...new Set($('#link').value.split(/\s+/).map((s) => s.trim()).filter(Boolean))]
}
function linkNote() {
  const note = $('#linkNote')
  if (!note) return
  const n = downloadLinks().length, kind = $('#kind')?.value
  note.textContent =
    n < 2 ? '' : n + ' 個連結，依序下載' + (kind === 'Albums' ? '，全部放進同一張專輯' : kind === 'Playlists' ? '，全部放進同一個播放清單' : '')
}

function submitDownload() {
  const links = downloadLinks()
  if (!links.length) return $('#link').focus()
  const bad = links.find((l) => !/^https:\/\/[^\s"]+$/i.test(l))
  if (bad) {
    $('#status').textContent = '請貼上 https:// 開頭的連結：' + bad
    return $('#link').focus()
  }
  startProgress('正在取得音訊資訊…')
  send('download', { link: links.join('\n'), format: $('#format').value, ...downloadTarget() })
}
function downloadCollections() {
  return typeof LML === 'undefined'
    ? { albums, lists }
    : { albums: db.albums.slice().reverse(), lists: db.playlists }
}
function showDownload(name, body) {
  if (typeof LML === 'undefined') dialog(name, body)
  else show(name, body)
}
