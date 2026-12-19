'use strict'
function downloads() {
  const { albums, lists } = downloadCollections()
  showDownload(
    '下載音樂',
    '<fieldset ' +
      (busy ? 'disabled' : '') +
      '><small>YouTube Music</small><input id="link" placeholder="貼上歌曲、專輯或播放清單連結"><small>下載類型</small><select id="kind"><option value="Singles">單一歌曲</option><option value="Albums">專輯</option><option value="Playlists">播放清單</option></select><div id="destination"></div><small>音訊格式</small><select id="format">' +
      ['best', 'opus', 'mp3', 'm4a', 'wav', 'flac', 'aac', 'alac', 'vorbis']
        .map(
          (f) => '<option value="' + f + '">' + (f === 'best' ? '自動最佳' : f.toUpperCase()) + '</option>',
        )
        .join('') +
      '</select><small id="path"></small><label class="autoLyrics"><input type="checkbox" id="autoLyrics"' + (autoLyricsOn() ? ' checked' : '') +
      '>下載完成後自動找歌詞（LRCLIB）</label></fieldset><p id="status"></p><progress id="downloadProgressBar" max="100" hidden></progress><button class="pill" data-a="fetch" ' +
      (busy ? 'disabled' : '') +
      '>' +
      icon('download') +
      '開始下載</button>',
  )
  $('#status').textContent = downloadState
  $('#autoLyrics').onchange = (e) => localStorage.setItem('autoLyrics', e.target.checked ? 'on' : 'off')
  if (busy) {
    $('#downloadProgressBar').hidden = false
    $('dialog fieldset').hidden = true
    $('[data-a=fetch]').hidden = true
  }
  $('#kind').onchange = () => {
    const kind = $('#kind').value,
      items = kind === 'Albums' ? albums : lists
    $('#destination').innerHTML =
      kind === 'Singles'
        ? ''
        : '<small>儲存至</small><select id="folder"><option value="">自動建立或加入同名項目</option>' +
          items.map((a, i) => '<option value="' + i + '">' + esc(a.title) + '</option>').join('') +
          '</select><input id="custom" placeholder="填入' + (kind === 'Albums' ? '專輯' : '播放清單') + '名稱 若名稱留空即使用來源" maxlength="65">'
    if (kind !== 'Playlists')
      $('#destination').insertAdjacentHTML(
        'beforeend',
        '<small>' +
          (kind === 'Singles' ? '歌曲藝人' : '專輯藝人') +
          '</small><input id="albumArtist" maxlength="120" placeholder="留空時使用來源藝人">' +
          (kind === 'Singles'
            ? '<small class="artistNote">若音源已存在，填寫藝人會同步更新共用歌曲。</small>'
            : ''),
      )
    const update = () => {
      const i = $('#folder')?.value
      if ($('#custom')) $('#custom').hidden = i !== ''
      if (kind === 'Albums') {
        $('#albumArtist').value = items[i]?.artist || ''
        $('#albumArtist').readOnly = !!items[i]
      }
      $('#path').textContent = 'Music / Audio　·　已有音源會共用，保留原格式'
    }
    if ($('#folder')) {
      $('#folder').onchange = update
      $('#custom').oninput = update
    }
    update()
  }
  $('#kind').onchange()
  $('#link').focus()
}

function submitDownload() {
  const { albums, lists } = downloadCollections()

  const link = $('#link').value.trim()
  if (!link) return $('#link').focus()
  const kind = $('#kind').value,
    i = $('#folder')?.value,
    existing = i !== undefined && i !== '' ? (kind === 'Albums' ? albums : lists)[i] : null
  const target = existing?.id || ''
  const folder = existing?.title || $('#custom')?.value.trim() || ''
  $('dialog fieldset').disabled = true
  busy = true
  $('[data-a=fetch]').disabled = true
  $('#status').textContent = downloadState = '正在取得音訊資訊…'
  $('#downloadProgressBar').hidden=false
  $('#downloadProgressBar').removeAttribute('value')
  send('download', {
    link,
    artist: $('#albumArtist')?.value.trim() || '',
    format: $('#format').value,
    folder,
    kind,
    target,
  })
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
