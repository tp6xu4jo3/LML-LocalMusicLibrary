'use strict'
function dialog(title, body) {
  closeMenu()
  modal.innerHTML = heading(title, btn('dismiss', 'x', '關閉', 'round')) + body
  modal.querySelectorAll('.songChoices,.batchFields,.albumImpact,details').forEach((el) => overlayScroll(el))
  if (!modal.open) modal.showModal()
}
let pending = [],
  art = 0,
  editing = false,
  playlistDraft = null
function editor(edit = false, files = []) {
  pending = files
  editing = edit
  const l = edit ? lists[selected] : null
  art = l?.art ?? lists.length % 6
  playlistDraft = { cover: l?.cover || null, preview: l?.preview || null }
  const choices = albumChoices(l || { files })
  artAlbum = choices.find((a) => a.id === l?.coverAlbum)?.id || ''
  const picks = Array.from(
    { length: 6 },
    (_, i) =>
      '<img class="' +
      (!playlistDraft.cover && !playlistDraft.preview && !artAlbum && art === i ? 'active' : '') +
      '" data-a="art" data-v="' +
      i +
      '" src="' +
      design(i) +
      '">',
  ).join('')
  const covers = choices
    .map(
      (a) =>
        '<img class="' +
        (artAlbum === a.id ? 'active' : '') +
        '" title="' +
        esc(a.title) +
        '" data-a="albumArt" data-v="' +
        albums.indexOf(a) +
        '" src="' +
        a.image +
        '">',
    )
    .join('')
  dialog(
    edit ? '編輯播放清單' : '建立播放清單',
    '<input id="name" maxlength="55" placeholder="播放清單名稱" value="' +
      esc(l?.title || '') +
      '"><small>原創封面</small><div class="pick">' +
      picks +
      '</div>' +
      (covers ? '<small>清單內的專輯</small><div class="pick">' + covers + '</div>' : '') +
      '<button class="localImage" data-a="playlistUpload">' +
      icon('download') +
      '從本機上傳</button><button class="pill" data-a="save">儲存</button>',
  )
  $('#name').focus()
  updateListUpload()
}
function updateListUpload() {
  const el = $('[data-a=playlistUpload]')
  if (!el) return
  const uri = playlistDraft.preview || (playlistDraft.cover ? src('Music/Covers/' + playlistDraft.cover) : '')
  el.classList.toggle('active', !!uri)
  el.innerHTML = (uri ? '<img src="' + uri + '">' : icon('download')) + '從本機上傳'
}
function chooser() {
  const l = lists[selected]
  dialog(
    '選擇歌曲',
    '<div class="songChoices">' +
      songs
        .slice()
        .reverse()
        .map(
          (t) =>
            '<label class="row"><input style="width:auto;accent-color:#69e0ce" type="checkbox" value="' +
            t.id +
            '" ' +
            (l.files.includes(t.file) ? 'checked' : '') +
            '><span class="cut"><b>' +
            esc(t.title) +
            '</b><small>' +
            esc(t.album.title) +
            '</small></span></label>',
        )
        .join('') +
      '</div><button class="pill" data-a="apply">完成</button>',
  )
}
let coverDraft = null
function coverEditor(kind, folder, title, image) {
  const label = { album: '專輯', artist: '藝人', song: '歌曲' }[kind]
  coverDraft = { folder, kind }
  const picks = Array.from(
    { length: 6 },
    (_, i) =>
      '<button data-a="presetCover" data-v="' +
      i +
      '" aria-label="原創封面 ' +
      (i + 1) +
      '" aria-pressed="false"><img src="' +
      design(i) +
      '"></button>',
  ).join('')
  dialog(
    '更換' + label + '封面',
    '<section class="coverEditor ' +
      kind +
      '"><img class="coverPreview" src="' +
      image +
      '"><b class="cut">' +
      esc(title) +
      '</b><small>原創封面</small><div class="coverGrid">' +
      picks +
      '</div><button class="localImage" data-a="localImage">' +
      icon('download') +
      '從本機上傳</button><button class="pill" data-a="applyCover" disabled>儲存</button></section>',
  )
}
function previewCover(draft, src, index = -1) {
  if (draft !== coverDraft || !modal.open || !$('.coverPreview')) return
  draft.image = src
  draft.index = index
  $('.coverPreview').src = src
  $$('.coverGrid button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
  $('.localImage').classList.toggle('active', index === -1)
  $('[data-a=applyCover]').disabled = false
}
function pickCover(draft) {
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/png,image/jpeg,image/webp'
  file.onchange = async () => {
    if (!file.files.length) return
    try {
      const img = await createImageBitmap(file.files[0]),
        c = document.createElement('canvas'),
        size = Math.min(img.width, img.height)
      c.width = c.height = Math.min(1400, size)
      c.getContext('2d').drawImage(
        img,
        (img.width - size) / 2,
        (img.height - size) / 2,
        size,
        size,
        0,
        0,
        c.width,
        c.height,
      )
      img.close()
      const jpeg = c.toDataURL('image/jpeg', 0.92)
      if (draft === playlistDraft && modal.open && $('[data-a=playlistUpload]')) {
        draft.cover = null
        draft.preview = jpeg
        artAlbum = ''
        modal.querySelectorAll('.pick img').forEach((el) => el.classList.remove('active'))
        updateListUpload()
      } else previewCover(draft, jpeg)
    } catch {
      toast('無法讀取圖片，請選擇 JPG、PNG 或 WebP')
    }
  }
  file.click()
}
let batchLabel = ''
function progressText(d) {
  const count = d.total ? '第 ' + d.position + ' / ' + d.total + ' 首　' : ''
  return count + d.status + '　·　已加入 ' + d.added + ' 首　·　跳過 ' + d.skipped + ' 首'
}
function downloads() {
  dialog(
    '下載音樂',
    '<fieldset ' +
      (busy ? 'disabled' : '') +
      '><small>YouTube Music</small><input id="link" placeholder="貼上歌曲、專輯或播放清單連結"><small>下載類型</small><select id="kind"><option value="Singles">單一歌曲</option><option value="Albums">專輯</option><option value="Playlists">播放清單</option></select><div id="destination"></div><small>音訊格式</small><select id="format">' +
      ['best', 'opus', 'mp3', 'm4a', 'wav', 'flac', 'aac', 'alac', 'vorbis']
        .map(
          (f) => '<option value="' + f + '">' + (f === 'best' ? '自動最佳' : f.toUpperCase()) + '</option>',
        )
        .join('') +
      '</select><small id="path"></small></fieldset><p id="status"></p><button class="pill" data-a="fetch" ' +
      (busy ? 'disabled' : '') +
      '>' +
      icon('download') +
      '開始下載</button>',
  )
  $('#status').textContent = downloadState
  if (busy) {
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
          '</select><input id="custom" placeholder="名稱留空時，使用來源名稱" maxlength="65">'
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
function downloadSummary(d) {
  const added = d.results?.length || 0,
    reused = d.results?.filter((r) => r.reused).length || 0
  const parts = []
  if (d.total) parts.push('處理進度 ' + d.position + ' / ' + d.total)
  if (added) parts.push('已加入 ' + added + ' 首')
  if (reused) parts.push('沿用 ' + reused + ' 份音源')
  if (d.skipped) parts.push('已跳過 ' + d.skipped + ' 首 Premium／會員限定歌曲')
  if (d.failure) parts.push(d.failure)
  return parts.join('，')
}
