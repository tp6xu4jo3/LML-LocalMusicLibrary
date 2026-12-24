'use strict'
function dialog(title, body, back = '') {
  modal.innerHTML = heading(title, btn('dismiss', 'x', '關閉', 'round')) + body
  // back: the action that leads back, or the name of a settings page.
  if (back) modal.querySelector('.heading').insertAdjacentHTML('afterbegin', btn(settingsPages[back] ? 'setting' : back, 'back', '返回', 'round', back))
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
  // Laid out like the album and song editors: preview, name, covers, then upload | save.
  const own = !playlistDraft.cover && !playlistDraft.preview
  const pick = (action, v, image, on, title = '') =>
    '<button data-a="' + action + '" data-v="' + v + '" aria-pressed="' + on + '"' +
    (title ? ' title="' + esc(title) + '" aria-label="' + esc(title) + '"' : ' aria-label="原創封面 ' + (v + 1) + '"') +
    '><img draggable="false" src="' + image + '"></button>'
  const picks = Array.from({ length: 6 }, (_, i) => pick('art', i, design(i), own && !artAlbum && art === i)).join('')
  const songCovers = songCoverChoices(l || { files })
  const fromSong = songCovers.some((t) => t.cover === playlistDraft.cover)
  const covers = choices.map((a) => pick('albumArt', albums.indexOf(a), a.image, own && artAlbum === a.id, a.title)).join('') +
    songCovers.map((t) => pick('songArt', esc(t.cover), songArt(t), !playlistDraft.preview && playlistDraft.cover === t.cover, t.title)).join('')
  dialog(
    edit ? '編輯播放清單' : '建立播放清單',
    '<section class="coverEditor playlistEditor"><img class="coverPreview" src="' + (l ? listArt(l) : design(art)) + '">' +
      '<label>播放清單名稱<input id="name" maxlength="55" placeholder="播放清單名稱" value="' + esc(l?.title || '') + '"></label>' +
      '<small>原創封面</small><div class="coverGrid">' + picks + '</div>' +
      (covers ? '<small>清單內的專輯與單曲</small><div class="coverGrid">' + covers + '</div>' : '') +
      '<div class="editorActions"><button class="localImage" data-a="playlistUpload">' + icon('download') +
      '上傳播放清單封面</button><button class="pill" data-a="save">儲存</button></div></section>',
  )
  $('#name').focus()
  updateListUpload(fromSong)
}
// Mark the chosen cover in the grids and show it in the preview.
function markPlaylistCover(button) {
  modal.querySelectorAll('.playlistEditor .coverGrid button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
  const image = button?.querySelector('img')?.src
  if (image) modal.querySelector('.playlistEditor .coverPreview').src = image
}
function updateListUpload(fromSong = false) {
  const el = $('[data-a=playlistUpload]')
  if (!el) return
  const uri = playlistDraft.preview || (playlistDraft.cover ? src('Music/Covers/' + playlistDraft.cover) : '')
  el.classList.toggle('active', !!uri && !fromSong)
  if (uri) modal.querySelector('.playlistEditor .coverPreview').src = uri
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
function pickCover(draft) {
  chooseCover(jpeg => {
      if (draft === playlistDraft && modal.open && $('[data-a=playlistUpload]')) {
        draft.cover = null
        draft.preview = jpeg
        artAlbum = ''
        markPlaylistCover(null)
        updateListUpload()
    }
  })
}
let batchLabel = ''
function progressText(d) {
  const count = d.total ? '第 ' + d.position + ' / ' + d.total + ' 首　' : ''
  return count + d.status + '　·　已加入 ' + d.added + ' 首' + (d.skipped ? '　·　跳過 ' + d.skipped + ' 首' : '')
}
function downloadSummary(d) {
  const added = d.results?.length || 0,
    reused = d.results?.filter((r) => r.reused).length || 0
  const parts = []
  if (d.total) parts.push('處理進度 ' + d.position + ' / ' + d.total)
  if (added) parts.push((d.refetch ? '已補回 ' : '已加入 ') + added + ' 首')
  if (reused) parts.push('沿用 ' + reused + ' 份音源')
  if (d.skipped) parts.push('已跳過 ' + d.skipped + ' 首 Premium／會員限定歌曲')
  if (d.failure) parts.push(d.failure)
  return parts.join('，')
}
