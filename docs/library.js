'use strict'
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)]
const audio = $('audio'),
  page = $('#page'),
  modal = $('dialog'),
  stage = $('#stage'),
  query = $('#query'),
  vol = $('#volume'),
  seek = $('#seek')
const host = window.previewHost || chrome.webview
const send = (cmd, o = {}) => host.postMessage({ cmd, ...o })
paths.mini = 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 11h6v6h-6z'
paths.restore = 'M5 19L19 5M6 5H19V18'
$$('[data-i]').forEach((i) =>
  i.replaceWith(document.createRange().createContextualFragment(icon(i.dataset.i))),
)
const src = (f) => (window.previewHost ? host.url(f) : '/' + f.split('/').map(encodeURIComponent).join('/'))
let albums = [],
  songs = [],
  lists = [],
  mix = [],
  current = null,
  queue = [],
  base = [],
  index = 0,
  shuffled = false,
  repeat = 0,
  route = 'home',
  selected = 0,
  shown = [],
  ctx,
  analyser,
  fft,
  downloadState = '',
  busy = false,
  toastTimer
function toast(t) {
  $('#toast').textContent = t
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 3200)
}
function save(upload = null) {
  for (const l of lists) l.id ??= crypto.randomUUID().replaceAll('-', '')
  send('save', {
    value: JSON.stringify(
      lists.map(({ id, title, art, files, coverAlbum, cover }) => ({
        id,
        title,
        art,
        trackIds: files,
        coverAlbum,
        cover,
      })),
    ),
    ...(upload ? { uploadId: upload.id, image: upload.preview.split(',')[1] } : {}),
  })
}
// Home "隨機選曲" and the songs that follow a finished queue come from the same pick.
const randomSelection = () => shuffledCopy(songs).slice(0, 10)
const shuffledCopy = (arr) => {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const members = (l) => l.files.map((f) => songs.find((s) => s.file === f)).filter(Boolean)
let singles = [],
  artistSingles = false
let trackCredits = new Map()
let catalogData
function library({ library: db, missing, importTools }) {
  if (choosing) {
    modal.close()
    resetSelection()
  }
  catalogData = db
  const prev = route === 'album' ? albums[selected]?.id : route === 'list' ? lists[selected]?.id : null
  const unavailable = new Set(missing)
  trackCredits = new Map(db.tracks.map((t) => [t.id, t.artist]))
  const byId = new Map()
  songs = db.tracks
    .filter((t) => !unavailable.has(t.id))
    .map((t, id) => {
      const track = { ...t, id, file: t.id, source: 'Music/Audio/' + t.file }
      byId.set(t.id, track)
      return track
    })
  albums = db.albums
    .map((a) => {
      const album = { ...a, image: a.cover ? src('Music/Covers/' + a.cover) : design(4) }
      album.tracks = a.entries
        .filter((e) => byId.has(e.trackId))
        .map((e) => {
          const song = byId.get(e.trackId)
          if (!song.album) {
            song.album = album
            song.number = e.number
            return song
          }
          return { ...song, number: e.number, album }
        })
      return album
    })
    .reverse() // Imports append albums. Resolve shared audio before reversing the display order.
  lists = db.playlists.map((l) => ({ ...l, files: l.trackIds.slice() }))
  singles = db.singles.map((id) => byId.get(id)).filter(Boolean)
  const solo = { title: '單曲', artist: '本機音樂', image: design(1), tracks: singles }
  for (const t of songs)
    if (!t.album)
      t.album = { ...solo, artist: t.artist || solo.artist, tracks: singles.includes(t) ? singles : [t] }
  artistCovers = db.artistCovers || {}
  buildArtists()
  if (prev) selected = (route === 'album' ? albums : lists).findIndex(a => a.id === prev)
  mix = randomSelection()
  if (current && !byId.has(current.file)) {
    audio.pause()
    current = null
    queue = []
    base = []
    audio.removeAttribute('src')
    audio.load()
    stage.hidden = true
    $('#now').innerHTML = ''
    $('#total').textContent = '0:00'
  }
  if (!current && songs.length) {
    current =
      songs.find((t) => t.file === localStorage.last || (t.legacy && t.legacy === localStorage.last)) ||
      songs[0]
    base = queue = current.album.tracks
    index = queue.indexOf(current)
    now()
  } else if (current) {
    const find = (t) =>
      albums.find((a) => a.id === t.album.id)?.tracks.find((s) => s.file === t.file) || byId.get(t.file)
    current = find(current)
    base = base.map(find).filter(Boolean)
    queue = queue.map(find).filter(Boolean)
    index = queue.findIndex((t) => t.file === current.file)
    now()
  }
  if (!current) {
    $('.miniInfo img').hidden = true
    $('#mini h2').textContent = 'LML'
    $('#mini small').textContent = ''
  }
  render()
  if (importTools) toast('匯入新歌前，請先將 ' + importTools + ' 放入 LML.app/tools')
  else if (missing.length) toast('找不到 ' + missing.length + ' 個音檔，已保留原有引用')
}
let artists = [],
  artistCovers = {},
  artAlbum = '',
  drag = null,
  blockClick = 0,
  returnArtist = ''
function songArt(t) {
  return t.cover ? src('Music/Covers/' + t.cover) : t.album.image
}
function albumChoices(l) {
  return albums.filter((a) => a.cover && a.tracks.some((t) => l.files.includes(t.file)))
}
// Songs in the list with art of their own (singles, or a song whose cover differs from its
// album's), one per picture, so a playlist can use them as its cover too.
function songCoverChoices(l) {
  const seen = new Set(albumChoices(l).map((a) => a.cover))
  return songs.filter((t) => t.cover && l.files.includes(t.file) && !seen.has(t.cover) && seen.add(t.cover))
}
function listArt(l) {
  return (
    l.preview ||
    (l.cover
      ? src('Music/Covers/' + l.cover)
      : albumChoices(l).find((a) => a.id === l.coverAlbum)?.image || design(l.art))
  )
}
function artistLink(name) {
  if (!name) return '未指定藝人'
  const i = artists.findIndex((a) => a.name === name)
  return i < 0
    ? esc(name)
    : '<span class="artistLink" data-a="artist" data-v="' + i + '">' + esc(name) + '</span>'
}
function buildArtists() {
  artists = [...new Set([...songs.map((t) => t.artist), ...albums.map((a) => a.artist)])]
    .filter(Boolean)
    .map((name) => {
      const records = albums.filter((a) => a.artist === name)
      const tracks = songs.filter((t) => t.artist === name)
      const portrait = tracks.find((t) => t.cover)
      const image = Object.hasOwn(artistCovers, name)
        ? src('Music/Covers/' + artistCovers[name])
        : records.find((a) => a.cover)?.image || (portrait ? songArt(portrait) : design(3))
      return { name, records, tracks, image }
    })
    .sort((a, b) => b.tracks.length - a.tracks.length)
}
function listCard(l, i, a = 'list') {
  return (
    '<button class="list" data-a="' +
    a +
    '" data-v="' +
    i +
    '"><img draggable="false" src="' +
    listArt(l) +
    '"><span class="cut"><b>' +
    esc(l.title) +
    '</b><small>' +
    members(l).length +
    ' 首歌曲</small></span>' +
    icon('right') +
    '</button>'
  )
}
let choosing = false
const checkedTracks = new Set()
function resetSelection() {
  choosing = false
  checkedTracks.clear()
  syncSelection()
}
function pickedIds() {
  return [...new Set(shown.filter((t) => checkedTracks.has(t.file)).map((t) => t.file))]
}
function selectButton() {
  const label = choosing ? '結束選取' : '選取歌曲'
  return (
    '<button data-a="selectTracks" class="round selectIcon" title="' +
    label +
    '" aria-label="' +
    label +
    '" aria-pressed="' +
    choosing +
    '" ' +
    (shown.length ? '' : 'disabled') +
    '>' +
    icon('check') +
    '</button>'
  )
}
function toolbar() {
  return (
    '<span class="count" aria-live="polite">已選 ' +
    checkedTracks.size +
    ' 首</span><button data-a="checkAll">全選</button><button data-a="checkNone">全取消</button>' +
    btn('bulk', 'more', '所選歌曲的選項', 'round dots') +
    btn('selectTracks', 'x', '結束選取', 'endPick')
  )
}
function syncSelection() {
  const bar = $('.selectionTools')
  if (!bar) return
  bar.hidden = !choosing
  bar.innerHTML = choosing ? toolbar() : ''
  if (!choosing) return
  bar.querySelector('[data-a=bulk]').disabled = !checkedTracks.size
  bar.querySelector('[data-a=checkNone]').disabled = !checkedTracks.size
  bar.querySelector('[data-a=checkAll]').disabled = shown.every((t) => checkedTracks.has(t.file))
  for (const row of $$('#page .row[data-file]')) {
    const on = checkedTracks.has(row.dataset.file)
    row.classList.toggle('marked', on)
    row.querySelector('input').checked = on
  }
}
function toggleSelection() {
  choosing = !choosing
  checkedTracks.clear()
  render()
}
function closeSelection() {
  resetSelection()
  modal.close()
  render()
}
function manageSelection(a, anchor) {
  const ids = pickedIds()
  if (!choosing || !ids.length || busy) return
  const tracks = ids.map((f) => songs.find((t) => t.file === f))
  if (a === 'bulk') {
    if (ids.length === 1) return songMenu(tracks[0].id,anchor,false)
    options(
      '已選 ' + ids.length + ' 首',
      [
        ['bulkAdd', '加入播放清單'],
        ['bulkRename', '編輯'],
        route === 'list' && ['bulkRemove', '從這份播放清單移除'],
        ['bulkDelete', '刪除音源', '', true],
      ],
      anchor,
    )
  } else if (a === 'bulkAdd') {
    addDialog(ids)
  } else if (a === 'bulkRename') {
    editMetadata('tracks', ids)
  } else if (a === 'bulkRemove' && route === 'list') {
    dialog(
      '移出 ' + ids.length + ' 首歌曲？',
      '<p>只會從「' +
        esc(lists[selected].title) +
        '」移除，音源與其他清單都會保留。</p><div class="actions"><button data-a="dismiss">取消</button><button class="pill" data-a="bulkUnlink">移出清單</button></div>',
    )
  } else if (a === 'bulkUnlink' && route === 'list') {
    lists[selected].files = lists[selected].files.filter((f) => !checkedTracks.has(f))
    save()
    closeSelection()
    toast('已移出 ' + ids.length + ' 首歌曲')
  } else if (a === 'bulkDelete') {
    const refs = []
    for (const album of albums) {
      const count = album.entries.filter((e) => checkedTracks.has(e.trackId)).length
      if (count)
        refs.push(
          '專輯《' +
            esc(album.title) +
            '》' +
            (count === album.entries.length ? '將一併移除' : '將少 ' + count + ' 首'),
        )
    }
    for (const l of lists) {
      const n = l.files.filter((f) => checkedTracks.has(f)).length
      if (n) refs.push('播放清單「' + esc(l.title) + '」將少 ' + n + ' 首')
    }
    const n = singles.filter((t) => checkedTracks.has(t.file)).length
    if (n) refs.push('單曲將少 ' + n + ' 首')
    dialog(
      '刪除 ' + ids.length + ' 份共用音源？',
      '<p>所選音檔將移到 Windows 資源回收筒，並從所有引用處移除。</p><details><summary>查看所選歌曲</summary><p>' +
        tracks.map((t) => esc(t.title)).join('<br>') +
        '</p></details><div class="albumImpact">' +
        refs.join('<br>') +
        '</div><div class="actions"><button data-a="dismiss">取消</button><button class="pill danger" data-a="bulkErase">刪除 ' +
        ids.length +
        ' 份音源</button></div>',
    )
    modal.dataset.eraseIds = JSON.stringify(ids)
  } else if (a === 'bulkErase') {
    if (
      !modal.open ||
      !modal.querySelector('[data-a=bulkErase]') ||
      JSON.stringify(ids) !== modal.dataset.eraseIds
    )
      return
    delete modal.dataset.eraseIds
    if (checkedTracks.has(current?.file)) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      stage.hidden = true
    }
    closeSelection()
    send('batchTracks', { mode: 'delete', value: JSON.stringify(ids) })
  }
}
function addDialog(files) {
  pending = files
  dialog(
    '加入播放清單 · ' + files.length + ' 首',
    lists.map((l, n) => listCard(l, n, 'put')).join('') +
      '<button class="pill" data-a="newwith">建立播放清單</button>',
  )
}
function rows(arr, compact = false, action = 'row') {
  const picking = choosing && action === 'row'
  return (
    arr
      .map(
        (s, i) =>
          '<div class="row ' +
          (s.file === current?.file ? 'active' : '') +
          '" data-file="' +
          esc(s.file) +
          '" data-a="' +
          action +
          '" data-v="' +
          i +
          '">' +
          (picking ? '<input type="checkbox" tabindex="0" aria-label="選取 ' + esc(s.title) + '">' : '') +
          '<img draggable="false" src="' +
          songArt(s) +
          '"><div class="cut"><b>' +
          esc(s.title) +
          '</b><small>' +
          artistLink(s.artist) +
          '</small></div>' +
          (!compact && s.album.id
            ? '<span class="sub" data-a="album" data-v="' +
              albums.indexOf(s.album) +
              '">' +
              esc(s.album.title) +
              '</span>'
            : '') +
          qualityBadge(s.quality) +
          '<time>' +
          time(s.seconds) +
          '</time>' +
          (picking ? '' : btn('songMore', 'more', '歌曲選項', 'dots', s.id)) +
          '</div>',
      )
      .join('') || '<p class="empty">沒有歌曲</p>'
  )
}
const heading = (title, extra = '') => '<div class="heading"><h2>' + title + '</h2>' + extra + '</div>'
let randomStart = false
function playControls(title = '播放') {
  return (
    '<button class="pill" data-a="start" data-label="' +
    title +
    '">' +
    icon('play') +
    '<span>' +
    (randomStart ? '隨機播放' : title) +
    '</span></button><button class="round mixMode" data-a="mix" title="切換隨機播放" aria-pressed="' +
    randomStart +
    '">' +
    icon('shuffle') +
    '</button>'
  )
}
const back = () =>
  '<button data-a="' +
  (returnArtist && route === 'album' ? 'backArtist' : 'home') +
  '" class="back">' +
  icon('back') +
  esc(returnArtist && route === 'album' ? returnArtist : '我的音樂庫') +
  '</button>'
function albumGrid(items, pin = false) {
  return (
    '<div class="albums">' +
    items
      .map((a) => {
        const i = albums.indexOf(a)
        const html = (
          '<button class="album" data-a="album" data-v="' +
          i +
          '"><div class="art"><img src="' +
          a.image +
          '"><span class="white" data-a="quick" data-v="' +
          i +
          '">' +
          icon('play') +
          '</span></div><b>' +
          esc(a.title) +
          '</b><small>' +
          artistLink(a.artist) +
          '</small></button>'
        )
        return pin ? homePins.mark('albums', a.id, html) : html
      })
      .join('') +
    '</div>'
  )
}
function artistStrip(items = artists, pin = false) {
  return (
    '<div class="artists">' +
    items
      .map(
        (a) => {
          const html = '<button data-a="artist" data-v="' +
          artists.indexOf(a) +
          '"><img src="' +
          a.image +
          '"><span class="cut"><b>' +
          esc(a.name) +
          '</b><small>' +
          a.tracks.length +
          ' 首歌曲</small></span></button>'
          return pin ? homePins.mark('artists', a.name, html) : html
        },
      )
      .join('') +
    '</div>'
  )
}
function render() {
  page.classList.toggle('picking', choosing)
  const q = query.value.trim().toLowerCase()
  if (q) {
    shown = songs.filter(s => matchesQuery(q,s.title,s.name,s.artist,s.album.title))
    const aa = albums.filter(a => matchesQuery(q,a.title,a.artist))
    const ar = artists.filter(a => matchesQuery(q,a.name))
    const ll = lists.filter(a => matchesQuery(q,a.title))
    const result = searchResults([
      ['songs','歌曲',shown,()=>rows(shown)],
      ['albums','專輯',aa,()=>albumGrid(aa)],
      ['artists','藝人',ar,()=>artistStrip(ar)],
      ['lists','播放清單',ll,()=>ll.map(x=>listCard(x,lists.indexOf(x))).join('')],
    ])
    page.innerHTML = '<br>' + heading('搜尋結果', result.tabs + btn('home','x','清除搜尋','round')) + result.body
    return
  }
  if (route === 'home') {
    shown = mix
    page.innerHTML =
      '<section class="hero"><canvas class="wave"></canvas><div><h1>我的音樂庫</h1><p>' +
      albums.length +
      ' 張專輯　·　' +
      songs.length +
      ' 首歌曲　·　' +
      lists.length +
      ' 個播放清單</p></div><div class="actions">' +
      playControls() +
      btn('scan', 'refresh', '重新掃描音樂庫', 'round') +
      '</div></section>' +
      heading('專輯', '<div class="headingTools">' + homePins.controls('albums') + '<button class="allPill" data-a="allAlbums">全部</button></div>') +
      albumGrid(homePins.order('albums', albums, x => x.id), true) +
      '<div class="artistBand">' +
      heading('藝人', '<div class="headingTools">' + homePins.controls('artists') + '<button class="allPill" data-a="allArtists">全部</button></div>') +
      artistStrip(homePins.order('artists',artists,x=>x.name),true) +
      '</div><div class="split"><div>' +
      heading('播放清單', '<div class="headingTools">' + homePins.controls('playlists') + btn('create','plus','建立播放清單','round') + '<button class="allPill" data-a="allLists">全部</button></div>') +
      '<section class="homeLists">' +
      homePins.order('playlists',lists,x=>x.id).map(x => homePins.mark('playlists',x.id,listCard(x,lists.indexOf(x)))).join('') +
      '</section></div><div>' +
      heading('隨機選曲', btn('remix', 'shuffle', '換一批', 'round')) +
      rows(mix) +
      '</div></div>' +
      '<button class="allLink" data-a="allSongs"><span>全部歌曲</span><small>' +
      songs.length +
      ' 首</small>' +
      icon('right') +
      '</button>'
  } else if (route === 'allAlbums' || route === 'allArtists') {
    const records = route === 'allAlbums'
    shown = []
    // Pinned cards come first here too, with the same pin button as the home page.
    const kind = records ? 'albums' : 'artists'
    page.innerHTML = back() + '<br><br>' + heading(records ? '全部專輯' : '全部藝人', '<div class="headingTools">' + homePins.controls(kind) + '</div>') +
      '<section class="catalog">' + (records ? albumGrid(homePins.order('albums', albums, x => x.id), true)
        : artistStrip(homePins.order('artists', artists, x => x.name), true)) + '</section>'
  } else if (route === 'allLists') {
    shown = []
    page.innerHTML = back() + '<br><br>' + heading('全部播放清單','<div class="headingTools">' + homePins.controls('playlists') + btn('create','plus','建立播放清單','round') + '</div>') +
      '<section class="sortLists">' + homePins.order('playlists',lists,x=>x.id).map(x => homePins.mark('playlists',x.id,listCard(x,lists.indexOf(x)))).join('') + '</section>'
  } else if (route === 'allSongs') {
    shown = songs.slice().reverse()
    page.innerHTML =
      back() +
      '<br><br>' +
      heading(
        '全部歌曲',
        (shown.length ? playControls() : btn('download', 'download', '下載歌曲', 'round')) + selectButton(),
      ) +
      (shown.length
        ? '<section class="songGrid">' + rows(shown, true) + '</section>'
        : '<p class="empty">尚無歌曲</p>')
  } else if (route === 'artist') {
    const a = artists.find((x) => x.name === selected)
    if (!a) return go('home')
    shown = (artistSingles ? singles.filter((t) => t.artist === a.name) : a.tracks).slice().reverse()
    const filter =
      '<button class="soloFilter" data-a="filterSingles" aria-pressed="' +
      artistSingles +
      '">只顯示單曲</button>'
    page.innerHTML =
      back() +
      '<section class="artistHero"><img class="haze" src="' +
      a.image +
      '"><img class="portrait" src="' +
      a.image +
      '"><div class="cut"><small>藝人</small><h1 class="cut">' +
      esc(a.name) +
      '</h1><p>' +
      (a.records.length ? a.records.length + ' 張專輯　·　' : '') +
      shown.length +
      ' 首歌曲</p><div class="actions">' +
      (shown.length ? playControls() : '') +
      btn('artistMore', 'more', '藝人選項', 'round dots') +
      '</div></div></section>' +
      (a.records.length ? heading('專輯') + albumGrid(a.records) : '') +
      '<br><br>' +
      heading('歌曲', selectButton() + filter) +
      (artistSingles && !shown.length ? '<p class="empty">這位藝人尚無單曲</p>' : rows(shown))
  } else {
    const album = route === 'album',
      obj = album ? albums[selected] : lists[selected]
    if (!obj) return go('home')
    shown = album ? obj.tracks : members(obj)
    page.innerHTML =
      back() +
      '<div class="detail"><img src="' +
      (album ? obj.image : listArt(obj)) +
      '"><div class="cut"><h1 class="cut">' +
      esc(obj.title) +
      '</h1><p>' +
      (album ? artistLink(obj.artist) + '　·　' : '播放清單　·　') +
      shown.length +
      ' 首歌曲</p><div class="actions">' +
      playControls() +
      (!album ? btn('choose', 'plus', '選擇歌曲', 'round') : '') +
      selectButton() +
      btn('more', 'more', '更多選項', 'round dots') +
      '</div></div></div>' +
      '<small class="hint">長按歌曲即可拖曳排序</small><section class="sortTracks">' +
      rows(shown, album) + '</section>'
  }
  syncSelection()
}
function go(r, i = 0) {
  homePins.cancel()
  artistSingles = false
  randomStart = false
  resetSelection()
  returnArtist = route === 'artist' && r === 'album' ? selected : ''
  route = r
  selected = i
  stage.hidden = true
  query.value = ''
  render()
  $('main').scrollTop = 0
}
