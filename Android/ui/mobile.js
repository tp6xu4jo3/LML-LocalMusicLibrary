'use strict'
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
const page = $('#page'),
  stage = $('#stage'),
  footer = $('footer'),
  main = $('main'),
  modal = $('dialog')
const send = (key, data = {}) => LML.send(key, JSON.stringify(data))
const button = (a, k, label, c = '', v = '') =>
  btn(a, k, label, c, esc(v)).replace('<button ', '<button aria-label="' + label + '" ')
const label = (a, s, c = '', v = '') =>
  '<button data-a="' + a + '" data-v="' + esc(v) + '" class="' + c + '">' + s + '</button>'
const head = (s, action = '') => '<div class="heading"><h2>' + esc(s) + '</h2>' + action + '</div>'
const image = (name, fallback = 4) =>
  LML.cover?.(name) || (
  /^[a-f0-9]{64}\.jpg$/.test(name) ? 'Covers/' + name : design(fallback % 6))
const img = (url) => '<img loading="lazy" alt="" src="' + url + '">'
const group = (key, id) => db[key].find((o) => o.id === id)
const members = (o) => (o.trackIds || o.entries.map((e) => e.trackId)).filter((id) => tracks.has(id))
const cover = (t) => image(t.cover || albumsBySong.get(t.id)?.cover, albumsBySong.has(t.id) ? 4 : 1)
const art = (o) => image(o.cover || group('albums', o.coverAlbum)?.cover, o.art || 0)
const names = (title, small) =>
  '<span class="cut"><b>' + esc(title) + '</b><small>' + esc(small) + '</small></span>'
const title = (t) => t.title || t.name
// The song in the player, for the shared code.
const shownSong = () => tracks.get(current)
const playPaused = () => !running
const brand = $('.brand')
brand.dataset.a = 'version'
brand.setAttribute('role', 'button')
let db,
  tracks = new Map(),
  albumsBySong = new Map(),
  artists = [],
  all = [],
  mix = [],
  shown = [],
  queue = [],
  route = 'home',
  subject = '',
  returnArtist = '',
  version,
  appVersion = '',
  lyricBase = null,
  latest
let current = '',
  running = false,
  random = false,
  repeat = 0,
  position = 0,
  sampledAt = 0,
  duration = 0,
  dragging = false,
  inMusic = false
let dialogAction,
  solo = false,
  hasService = false
function demoProgress(percent, error = '') {
  let splash=$('.startupSplash')
  if(!splash){
    splash=document.createElement('section')
    splash.className='startupSplash'
    splash.innerHTML=brand.outerHTML+'<progress max="100"></progress><p></p>'
    document.body.append(splash)
  }
  const bar=splash.querySelector('progress')
  if(percent<0){bar.removeAttribute('value')}else bar.value=percent
  splash.querySelector('p').textContent=error || ''
  splash.querySelector('p').hidden=!error
  if(error){
    const close=document.createElement('button');close.textContent='返回音樂庫';close.onclick=()=>splash.remove();splash.append(close)
  } else if(percent===100)splash.remove()
}
function intro(message) {
  switchMusic(false)
  localStorage.newHere = 'yes'
  db = null
  footer.hidden = stage.hidden = true
  $('#tools').innerHTML = ''
  page.innerHTML =
    '<section class="welcome">' +
    brand.outerHTML +
    '<h2>連接音樂庫</h2><p>' +
    esc(message) +
    '</p>' +
    label('choose', '選擇 Music / LML', 'pill') +
    '</section>'
  motion()
}
// gone: songs whose file is not on the phone. They stay in the library and are not shown.
function receive(data, installed, available, name, gone = []) {
  if (name) appVersion = String(name).replace(/^v?/, 'v')
  db = data
  version = installed
  latest = available
  gone = new Set(gone)
  tracks = new Map(db.tracks.filter((t) => !gone.has(t.id)).map((t) => [t.id, t]))
  all = [...tracks.keys()]
  if (lyricBase && !busy && !downloaded()) lyricBase = null
  if (!volumeSent) {
    volumeSent = true
    send('volume', { value: volume })
  }
  albumsBySong.clear()
  for (const o of db.albums)
    for (const e of o.entries) if (!albumsBySong.has(e.trackId)) albumsBySong.set(e.trackId, o)
  artists = [...new Set([...db.tracks.map((t) => t.artist), ...db.albums.map((o) => o.artist)])]
    .filter(Boolean)
    .map((name) => {
      const ids = all.filter((id) => tracks.get(id).artist === name)
      const records = db.albums.filter((o) => o.artist === name).reverse()
      const portrait = ids.map((id) => tracks.get(id)).find((t) => t.cover)
      return {
        name,
        ids,
        records,
        art: image(db.artistCovers[name] || records.find((o) => o.cover)?.cover || portrait?.cover, 3),
      }
    })
    .sort((a, b) => b.ids.length - a.ids.length)
  pendingOrder = null
  remix()
  $('#tools').innerHTML =
    button('search', 'search', '搜尋') + button('download', 'download', '下載', 'get') + musicButton() + button('setting', 'gear', '設定', 'gear')
  if (!tracks.has(current)) current = all[0] || ''
  if (!tracks.get(current)) {
    stage.hidden = true
    stage.replaceChildren()
    footer.replaceChildren()
  }
  if (
    (route === 'artist' && !artists.some((a) => a.name === subject)) ||
    (['albums', 'playlists'].includes(route) && !group(route, subject))
  ) {
    route = 'home'
    returnArtist = ''
  }
  footer.hidden = !tracks.get(current)
  draw()
  now()
  wantIcons()
  clearTimeout(tourTimer)
  tourTimer = setTimeout(tourLater, 600)
}
function remix() {
  mix = all.slice()
  for (let i = mix.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1))
    ;[mix[i], mix[j]] = [mix[j], mix[i]]
  }
  mix = mix.slice(0, 10)
}
function artistLink(name) {
  return name
    ? '<span class="artistLink" data-a="artist" data-v="' + esc(name) + '">' + esc(name) + '</span>'
    : ''
}
const songNames = (t) =>
  '<span class="cut"><b>' + esc(title(t)) + '</b><small>' + artistLink(t.artist) + '</small></span>'
function playControls(more = false, select = false) {
  return (
    '<div class="actions">' +
    label('playAll', icon('play') + '<span>' + (randomStart ? '隨機播放' : '播放') + '</span>', 'pill') +
    button('shuffleAll', 'shuffle', '切換隨機播放', 'round mixMode') +
    (route === 'home' ? button('reload','refresh','重新掃描音樂庫','round') : '') +
    (route === 'playlists' ? button('chooseSongs', 'plus', '選擇歌曲', 'round') : '') +
    (select ? button('select', 'check', '選取歌曲', 'round selectIcon') : '') +
    (more ? button('edit', 'more', '更多選項', 'round dots') : '') +
    '</div>'
  )
}
function rows(ids, jump = false) {
  if (!jump) shown = ids
  return (
    ids
      .map((id) => {
        const t = tracks.get(id),
          pick = choosing && !jump
        return (
          '<div class="row ' +
          (current === id ? 'active' : '') +
          '" data-a="' +
          (jump ? 'jump' : 'song') +
          '" data-v="' +
          esc(id) +
          '">' +
          (pick ? '<input type="checkbox" aria-label="選取 ' + esc(title(t)) + '">' : '') +
          img(cover(t)) +
          songNames(t) +
          qualityBadge(t.quality) +
          '<time>' +
          time(t.seconds) +
          '</time>' +
          (pick ? '' : button('options', 'more', '歌曲選項', 'dots', id)) +
          '</div>'
        )
      })
      .join('') || '<p class="empty">尚無歌曲</p>'
  )
}
function albumGrid(items, pin = false) {
  return (
    '<div class="albums">' +
    items
      .map(
        (o) => {
          const html = '<div class="album" data-a="albums" data-v="' +
          esc(o.id) +
          '"><div class="art">' +
          img(art(o)) +
          button('quick', 'play', '播放專輯', 'white', o.id) +
          '</div><b>' +
          esc(o.title) +
          '</b><small>' +
          artistLink(o.artist) +
          '</small></div>'
          return pin ? homePins.mark('albums',o.id,html) : html
        },
      )
      .join('') +
    '</div>'
  )
}
function listCard(o) {
  return label(
    'playlists',
    img(art(o)) + names(o.title, members(o).length + ' 首歌曲') + icon('right'),
    'list',
    o.id,
  )
}
function artistStrip(items = artists, pin = false) {
  return '<div class="artists">' +
      items.map(a => {
        const html = label('artist',img(a.art)+names(a.name,a.ids.length+' 首歌曲'),'',a.name)
        return pin ? homePins.mark('artists',a.name,html) : html
      })
        .join('') +
      '</div>'
}
function draw() {
  if (!db) return
  const backBtn = button('back', 'back', '返回', 'round')
  document.body.classList.toggle('searching', route === 'results')
  let html = ''
  if (route === 'home') {
    shown = mix
    html =
      '<section class="hero"><canvas class="wave"></canvas><div><h1>' + esc(libraryTitle()) + '</h1><p>' +
      db.albums.length +
      ' 張專輯　·　' +
      all.length +
      ' 首歌曲　·　' +
      db.playlists.length +
      ' 個播放清單</p></div>' +
      playControls() +
      '</section>'
    html +=
      head('專輯', '<div class="headingTools">'+homePins.controls('albums')+label('allAlbums','全部','allPill')+'</div>') + albumGrid(homePins.order('albums',db.albums.slice().reverse(),x=>x.id),true)
    html +=
      head('藝人','<div class="headingTools">'+homePins.controls('artists')+label('allArtists','全部','allPill')+'</div>') +
      artistStrip(homePins.order('artists',artists,x=>x.name),true)
    html +=
      head('播放清單','<div class="headingTools">'+homePins.controls('playlists')+button('create','plus','建立播放清單','round')+label('allLists','全部','allPill')+'</div>') +
      '<section class="homeLists">' +
      // A box three playlists tall that scrolls on its own (sized in mobile.css).
      homePins.order('playlists',db.playlists,x=>x.id).map(x=>homePins.mark('playlists',x.id,listCard(x))).join('') +
      '</section>'
    html += head('隨機選曲', button('remix', 'shuffle', '換一批', 'round')) + rows(mix)
    html += label('all', '全部歌曲 <small>' + all.length + ' 首</small>' + icon('right'), 'allLink')
  } else if (route === 'allAlbums' || route === 'allArtists') {
    const records = route === 'allAlbums'
    shown = []
    // Pinned cards come first here too, with the same pin button as the home page.
    html = backBtn + head(records ? '全部專輯' : '全部藝人', '<div class="headingTools">' + homePins.controls(records ? 'albums' : 'artists') + '</div>') +
      '<section class="catalog">' + (records ? albumGrid(homePins.order('albums',db.albums.slice().reverse(),x=>x.id),true)
        : artistStrip(homePins.order('artists',artists,x=>x.name),true)) + '</section>'
  } else if (route === 'allLists') {
    shown = []
    html = backBtn + head('全部播放清單','<div class="headingTools">' + homePins.controls('playlists') + button('create','plus','建立播放清單','round') + '</div>') +
      '<section class="sortLists">' + homePins.order('playlists',db.playlists,x=>x.id).map(x=>homePins.mark('playlists',x.id,listCard(x))).join('') + '</section>'
  } else if (route === 'artist') {
    const a = artists.find((x) => x.name === subject)
    if (!a) return go('home')
    const ids = (solo ? db.singles.filter((id) => tracks.get(id)?.artist === a.name) : a.ids)
      .slice()
      .reverse()
    html =
      backBtn +
      '<section class="artistHero"><img class="haze" alt="" src="' +
      a.art +
      '"><img class="portrait" alt="" src="' +
      a.art +
      '"><div><small>藝人</small><h1>' +
      esc(a.name) +
      '</h1><p>' +
      (a.records.length ? a.records.length + ' 張專輯　·　' : '') +
      ids.length +
      ' 首歌曲</p></div></section>' +
      playControls(true, false)
    if (a.records.length) html += head('專輯') + albumGrid(a.records)
    html +=
      head(
        '歌曲',
        button('select', 'check', '選取歌曲', 'round selectIcon') +
          '<button class="soloFilter" data-a="solo" aria-pressed="' +
          solo +
          '">只顯示單曲</button>',
      ) + rows(ids)
  } else if (route === 'albums' || route === 'playlists') {
    const o = group(route, subject)
    if (!o) return go('home')
    const ids = members(o),
      list = route === 'playlists'
    html =
      backBtn +
      '<section class="feature">' +
      img(art(o)) +
      '<div><small>' +
      (list ? '播放清單' : artistLink(o.artist)) +
      '</small><h1>' +
      esc(o.title) +
      '</h1><p>' +
      ids.length +
      ' 首歌曲</p></div></section>' +
      playControls(true, true)
    html += '<div class="listTools"><small>長按歌曲即可拖曳排序</small></div><section class="sortTracks">' +
      rows(ids) + '</section>'
  } else {
    const ids =
      route === 'all'
        ? all.slice().reverse()
        : all.filter((id) => {
            const t = tracks.get(id)
            return matchesQuery(subject, t.title, t.name, t.artist, albumsBySong.get(id)?.title)
          })
    html =
      backBtn +
      head('全部歌曲') +
      playControls(false, true) +
      rows(ids)
    if (route === 'results') {
      const ar = artists.filter(a=>matchesQuery(subject,a.name))
      const aa = db.albums.filter(a=>matchesQuery(subject,a.title,a.artist))
      const ll = db.playlists.filter(a=>matchesQuery(subject,a.title))
      const result = searchResults([
        ['songs','歌曲',ids,()=>rows(ids)],
        ['albums','專輯',aa,()=>albumGrid(aa)],
        ['artists','藝人',ar,()=>artistStrip(ar)],
        ['lists','播放清單',ll,()=>ll.map(listCard).join('')],
      ])
      if (!subject) shown = []
      // The field stays as it is while the results below it change, so typing goes on.
      if (!page.querySelector('.searchBar')) {
        page.innerHTML = '<div class="searchBar">' + backBtn + '<input type="search" enterkeyhint="search" autocomplete="off" maxlength="200" aria-label="搜尋" placeholder="歌曲、專輯、藝人或播放清單"></div><div class="found"></div>'
        bindSearch(page.querySelector('.searchBar input'))
      }
      page.querySelector('.found').innerHTML = !subject ? '' : result.tabs + result.body
      syncSelection()
      motion()
      return
    }
  }
  page.innerHTML = html
  syncSelection()
  syncStart()
  motion()
}
function openSearch() {
  go('results')
  const field = page.querySelector('.searchBar input')
  field.value = ''
  field.focus()
}
function bindSearch(field) {
  let later
  field.value = subject
  const look = () => {
    clearTimeout(later)
    if (route !== 'results' || !field.isConnected || subject === field.value.trim()) return
    subject = field.value.trim()
    draw()
  }
  field.oninput = () => {
    clearTimeout(later)
    later = setTimeout(look, 150)
  }
  field.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    look()
    field.blur()
  }
}
function syncStart() {
  const mixBtn = $('.mixMode')
  if (!mixBtn) return
  mixBtn.setAttribute('aria-pressed', randomStart)
  $('[data-a=playAll] span').textContent = randomStart ? '隨機播放' : '播放'
}
function resetPage() {
  choosing = false
  checked.clear()
  randomStart = false
  solo = false
}
function go(next, id = '') {
  if (modal.open) modal.close()
  homePins.cancel()
  returnArtist = route === 'artist' && next === 'albums' ? subject : ''
  resetPage()
  route = next
  subject = id
  stage.hidden = true
  draw()
  main.scrollTop = 0
  motion()
}
function back() {
  const over = $('#tour .skip') || $('dialog.lyricHelp[open] .heading button')
  if (over) {
    over.click()
    return true
  }
  if (modal.open) {
    if (dialogBack) dialogBack()
    else modal.close()
    return true
  }
  if (openList()) {
    hideSites()
    return true
  }
  if (inMusic) {
    const pop = $('.actionPopup:not(.peek)')
    if (pop) pop.remove()
    else LML.musicBack()
    return true
  }
  if (Lyrics.back()) return true
  if (stage.classList.contains('immersed')) {
    focusSong(false)
    return true
  }
  if (!stage.hidden) {
    stage.hidden = true
    motion()
    return true
  }
  if (choosing) {
    toggleSelect()
    return true
  }
  if (homePins.active()) { homePins.cancel(); draw(); return true }
  if (route === 'home') return false
  if (route === 'albums' && returnArtist) go('artist',returnArtist)
  else go('home')
  return true
}
function initialQueue() {
  const o = albumsBySong.get(current)
  return o ? members(o) : db.singles.includes(current) ? db.singles.filter((id) => tracks.has(id)) : [current]
}
function initialOrder() {
  const ids = initialQueue()
  if (!random) return ids
  if (!pendingOrder || pendingOrder[0] !== current) {
    const rest = ids.filter((id) => id !== current)
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[rest[i], rest[j]] = [rest[j], rest[i]]
    }
    pendingOrder = [current, ...rest]
  }
  return pendingOrder
}
function showQueue(ids, keepScroll = false) {
  const top = modal.scrollTop
  queue = (ids || initialOrder()).filter((id) => tracks.has(id))
  show('播放佇列', '<small class="hint">長按歌曲即可拖曳排序</small><div class="queueRows">' + rows(queue, true) + '</div>')
  sortableList(modal.querySelector('.queueRows'), modal, (from, to) => {
    const [id] = queue.splice(from, 1)
    queue.splice(to, 0, id)
    if (hasService) send('reorder', { ids: queue, from, to })
    else pendingOrder = queue.slice()
    showQueue(queue, true)
  })
  if (keepScroll) modal.scrollTop = top
  else modal.querySelector('.active')?.scrollIntoView({ block: 'center' })
}
// Play a song right after the current one; the player moves it there if it is already queued.
function playNext(id) {
  if (!hasService) return play([id], id)
  if (id === current) return toast('這首歌正在播放')
  send('playNext', { id })
  toast('已插入下一首')
  if (modal.open && modal.querySelector('.queueRows')) send('queue')
}
function initialPlay(action, id) {
  const order = initialOrder(),
    delta = action === 'next' ? 1 : action === 'prev' ? -1 : 0
  const target = id || order[(order.indexOf(current) + delta + order.length) % order.length]
  play(initialQueue(), target, random, action === 'toggle', order, action === 'jump')
}
// Redraws a bar for another song but leaves its buttons in the page, so a press that changes the
// song keeps its bounce and a volume hold carries on.
function redraw(bar, html, kept) {
  const next = document.createElement('template')
  next.innerHTML = html
  const old = kept.map((q) => bar.querySelector(':scope > ' + q))
  if (old.includes(null)) return void bar.replaceChildren(next.content)
  for (const el of [...bar.children]) if (!old.includes(el)) el.remove()
  let at = 0
  for (const el of [...next.content.children]) {
    if (kept.some((q) => el.matches(q))) at++
    else bar.insertBefore(el, old[at] || null)
  }
}
function now() {
  const t = tracks.get(current)
  if (!t) return
  setPattern(current)
  clearMotion()
  const art = cover(t),
    by = artistLink(t.artist),
    album = albumsBySong.get(current)
  redraw(
    footer,
    label('expand', '<span class="nowArt">' + img(art) + '</span><span class="cut"><span class="titleLine"><b>' + esc(title(t)) + '</b>' + qualityBadge(t.quality) + '</span><small>' + by + '</small></span>', 'now')
      .replace('<button ', '<button id="now" ') +
    button('prev', 'prev', '上一首') +
    button('toggle', 'play', '播放或暫停', 'white') +
    button('next', 'next', '下一首') +
    '<progress max="1" value="0"></progress>',
    ['[data-a=prev]', '[data-a=toggle]', '[data-a=next]'],
  )
  redraw(
    stage,
    button('stageMore', 'more', '歌曲選項', 'round stageMore') +
    button('back', 'x', '收起', 'round') +
    '<canvas class="wave"></canvas><div class="scene"><img alt="" draggable="false" data-a="coverToggle" src="' + art + '"></div><div class="meta"><div class="titleLine"><h2 class="cut">' + esc(title(t)) + '</h2>' + qualityBadge(t.quality) + '</div><small>' +
    by +
    '　·　' + (album ? '<span class="artistLink" data-a="albums" data-v="' + esc(album.id) + '">' + esc(album.title) + '</span>' : '單曲') +
    '</small></div><div class="timeline">' +
    slide('播放進度', 1000) +
    '<div><time></time><time></time></div></div><div class="controls">' +
    button('shuffle', 'shuffle', '隨機') +
    button('prev', 'prev', '上一首') +
    button('toggle', 'play', '播放或暫停', 'white') +
    button('next', 'next', '下一首') +
    button('repeat', 'repeat', '循環') +
    '</div>' +
    '<div class="songLinks">' +
    button('queue', 'queue', '播放佇列') +
    volumeKnob() +
    button('lyrics', 'lyrics', '歌詞') +
    '</div>',
    ['.controls', '.songLinks'],
  )
  setVolume(volume, false)
  if (!$('#stage .volume').onpointerdown) bindKnob($('#stage .volume'))
  bindSlide(
    $('#stage .timeline input'),
    (v) => {
      dragging = true
      progress(v / 1000)
    },
    (v) => {
      dragging = false
      seekMobile(Math.round((duration * v) / 1000))
    },
  )
  $$('.row').forEach((r) => r.classList.toggle('active', r.dataset.v === current))
  progress(position / Math.max(1, duration))
  modes()
  motion()
}
// Song mode's progress bar: a round-ended track and fill. Holding it shows its dot and swells it.
function slide(name, max) {
  return (
    '<span class="slide"><i></i><b></b><input aria-label="' + name + '" type="range" min="0" max="' + max + '" value="0"></span>'
  )
}
function bindSlide(input, move, end = () => {}) {
  const held = (on) => input.parentElement.classList.toggle('held', on)
  bindScrub(
    input,
    (v) => {
      held(true)
      move(v)
    },
    (v) => {
      held(false)
      end(v)
    },
  )
}
// LML's own volume, on top of the phone's. The page remembers it and tells the player.
let volume = Math.min(1, Math.max(0, +(localStorage.volume ?? 1) || 0)),
  volumeSent = false
function setVolume(value, tell = true) {
  value = Math.round(value * 100) / 100
  const knob = $('#stage .volume')
  if (knob) {
    knob.style.setProperty('--v', value)
    knob.setAttribute('aria-valuenow', Math.round(value * 100))
    knob.querySelector('b').textContent = Math.round(value * 100)
    const face = value ? 'sound' : 'mute'
    if (knob.dataset.face !== face) knob.querySelector('i').innerHTML = icon((knob.dataset.face = face))
  }
  if (!tell || value === volume) return
  localStorage.volume = volume = value
  send('volume', { value })
}
// The volume button: a tap mutes, a hold opens a ring around it with the gap on top. The ring's
// left end is 0 and its right end 100%, so turning counterclockwise makes LML louder. The ring is
// a thin line until the finger moves; then it thickens and shows its dot.
const knobSweep = 280
let knobUsed = 0
function volumeKnob() {
  return (
    '<button class="volume" role="slider" aria-label="LML 音量" aria-valuemin="0" aria-valuemax="100">' +
    '<span class="ring"><svg viewBox="0 0 120 120"><path d="M29.15 23.23A48 48 0 1 0 90.85 23.23" pathLength="100"/>' +
    '<path class="fill" d="M29.15 23.23A48 48 0 1 0 90.85 23.23" pathLength="100"/>' +
    '<g><circle cx="29.15" cy="23.23" r="8"/></g></svg><b></b></span><i></i></button>'
  )
}
function toggleMute() {
  if (volume) {
    localStorage.volumeBefore = volume
    setVolume(0)
  } else setVolume(+localStorage.volumeBefore || 0.5)
}
function bindKnob(knob) {
  let pointer = null, timer, x, y, angle, level, centre, pressed
  const ring = knob.querySelector('.ring')
  const open = () => {
    clearTimeout(timer)
    // Near the bottom of the screen the whole ring moves up enough to stay in view.
    const box = knob.getBoundingClientRect(),
      middle = box.top + box.height / 2,
      lift = Math.max(0, middle + 62 - stage.getBoundingClientRect().bottom)
    ring.style.setProperty('--lift', -lift + 'px')
    centre = [box.left + box.width / 2, middle - lift]
    level = volume
    angle = null
    knob.classList.add('open')
  }
  const close = () => {
    clearTimeout(timer)
    pointer = null
    knobUsed = performance.now()
    knob.classList.remove('open', 'turning')
  }
  knob.oncontextmenu = (e) => e.preventDefault()
  knob.onpointerdown = (e) => {
    if (pointer !== null || e.button !== 0) return
    e.preventDefault()
    pointer = e.pointerId
    x = e.clientX
    y = e.clientY
    pressed = performance.now()
    knob.setPointerCapture(pointer)
    timer = setTimeout(open, 140)
  }
  knob.onpointermove = (e) => {
    if (e.pointerId !== pointer) return
    if (!knob.classList.contains('turning')) {
      if (Math.hypot(e.clientX - x, e.clientY - y) < 8) return
      if (!knob.classList.contains('open')) open()
      knob.classList.add('turning')
    }
    // Only turning counts: the volume follows how far the finger went round, never where it is.
    const dx = e.clientX - centre[0],
      dy = e.clientY - centre[1]
    if (Math.hypot(dx, dy) < 16) return void (angle = null)
    const next = (Math.atan2(dy, dx) * 180) / Math.PI
    if (angle !== null) {
      const turned = ((angle - next + 540) % 360) - 180
      level = Math.min(1, Math.max(0, level + turned / knobSweep))
      setVolume(level)
    }
    angle = next
  }
  knob.onpointerup = (e) => {
    if (e.pointerId !== pointer) return
    // A slightly slow tap may already show the ring; it still counts as a tap.
    const tapped = !knob.classList.contains('turning') && performance.now() - pressed < 280
    close()
    if (tapped) toggleMute()
  }
  knob.onpointercancel = knob.onlostpointercapture = (e) => {
    if (e.pointerId === pointer) close()
  }
  knob.onkeydown = (e) => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key]
    if (step) setVolume(Math.min(1, Math.max(0, volume + step)))
    else if (e.key === 'Enter' || e.key === ' ') toggleMute()
    else return
    e.preventDefault()
  }
}
// The player's buttons as they stand.
function modes() {
  const face = playPaused() ? 'play' : 'pause'
  for (const b of $$('[data-a=toggle]'))
    if (b.dataset.face !== face) b.innerHTML = icon((b.dataset.face = face))
  $('#stage [data-a=shuffle]').classList.toggle('active', random)
  const r = $('#stage [data-a=repeat]')
  r.classList.toggle('active', repeat !== 0)
  r.classList.toggle('one', repeat === 2)
}
function progress(f) {
  f = Math.min(1, Math.max(0, f))
  $('footer progress').value = f
  const range = $('#stage .timeline input')
  if (!dragging) range.value = f * 1000
  range.parentElement.style.setProperty('--pct', f * 100 + '%')
  $('.timeline time').textContent = time((f * duration) / 1000)
  $('.timeline time:last-child').textContent = time(duration / 1000)
}
function statusUpdate(id, playing, ms, total, shuffle, loop) {
  if (!db || !all.length) return
  const next = tracks.has(id) ? id : all[0],
    changed = current !== next
  current = next
  if (!dragging && performance.now() > seekUntil) {
    position = id ? ms : 0
    sampledAt = performance.now()
  }
  duration = total > 1 ? total : tracks.get(current).seconds * 1000
  hasService = total > 0
  if (id && total > 0) {
    random = shuffle
    repeat = loop
  }
  if (changed) {
    dragging = false
    now()
    if (modal.open) modal.querySelector('.queueRows .active')?.scrollIntoView({ block: 'center' })
  }
  if (playing !== running || changed) {
    running = playing
    audio.paused = !playing
    motion()
    if (playing) wantLyrics(tracks.get(current))
  }
  if (!dragging) progress(position / Math.max(1, duration))
  modes()
}
function immerse(id) {
  if (!tracks.has(id)) return
  if (id !== current) {
    current = id
    position = 0
    duration = tracks.get(id).seconds * 1000
    dragging = false
    now()
  }
  stage.hidden = false
  motion()
}
function play(ids, id, shuffle = false, resume = false, order = null, open = true) {
  if (!ids.length) return
  random = shuffle
  const target = id || ids[shuffle ? Math.floor(Math.random() * ids.length) : 0]
  send('play', { ids, id: target, shuffle, repeat, resume, order })
  if (open) immerse(target)
}
// back: what the back button of the window, and the phone's own, lead to.
let dialogBack = null
function show(name, body, fn, back = null) {
  modal.innerHTML = head(name, button('close', 'x', '關閉', 'round')) + body
  dialogAction = fn
  dialogBack = back
  if (back) modal.querySelector('.heading').insertAdjacentHTML('afterbegin', button('dialogBack', 'back', '返回', 'round'))
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  motion()
}
// As on the desktop: back is a settings page's name, or a function.
const dialog = (name, body, back = '') => show(name, body, null, typeof back === 'function' ? back : settingsPages[back] || null)
modal.onclose = motion
function menu(name, items) {
  show(name, actionMenu(items.map(([name],i)=>({name,i})),({name,i},style)=>label('option',esc(name),style,i)), (i) => {
    modal.close()
    items[i][1]()
  })
}
function promptName(name, value, fn) {
  show(
    name,
    '<input maxlength="100" placeholder="' + esc(name) + '">' + label('option', '確定', 'pill'),
    () => {
      const s = $('dialog input').value.trim()
      if (s) {
        modal.close()
        fn(s)
      }
    },
  )
  const input = $('dialog input')
  input.value = value
  input.focus()
  input.select()
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) dialogAction()
  }
}
let choosing = false,
  randomStart = false,
  pendingOrder = null
const checked = new Set(),
  tools = $('.selectionTools')
function syncSelection() {
  tools.hidden = !choosing
  page.classList.toggle('picking', choosing)
  const b = $('.selectIcon')
  if (b) {
    b.disabled = !shown.length
    b.setAttribute('aria-pressed', choosing)
  }
  if (!choosing) return
  tools.innerHTML =
    '<span class="count">已選 ' +
    checked.size +
    ' 首</span>' +
    label('checkAll', '全選') +
    label('checkNone', '全取消') +
    button('bulk', 'more', '批次操作', 'round') +
    button('select', 'x', '結束選取', 'endPick')
  tools.querySelector('[data-a=bulk]').disabled = !checked.size
  $$('#page .row').forEach((r) => {
    const c = r.querySelector('input')
    if (c) c.checked = checked.has(r.dataset.v)
    r.classList.toggle('selected', checked.has(r.dataset.v))
  })
}
function toggleSelect() {
  choosing = !choosing
  checked.clear()
  draw()
}
function save(type) {
  if (choosing) toggleSelect()
  send('save', { [type]: db[type] })
}
function pickButtons(active, choices = [], songCovers = []) {
  const pick = (v, image, title) =>
    '<button type="button" data-pick="' + esc(v) + '" aria-pressed="' + (active === v) + '" aria-label="' + esc(title) + '">' + img(image) + '</button>'
  const picks = Array.from({ length: 6 }, (_, i) => pick(i, design(i), '原創封面 ' + (i + 1))).join('')
  const albums = choices.map((a) => pick(a.id, art(a), a.title)).join('') +
    songCovers.map((t) => pick('song:' + t.cover, image(t.cover, 1), t.title)).join('')
  return (
    '<small>原創封面</small><div class="coverGrid">' + picks + '</div>' +
    (albums ? '<small>清單內的專輯與單曲</small><div class="coverGrid">' + albums + '</div>' : '')
  )
}
function setupPicks(fn) {
  $$('dialog [data-pick]').forEach(
    (b) =>
      (b.onclick = () => {
        $$('dialog [data-pick]').forEach((k) => k.setAttribute('aria-pressed', String(k === b)))
        const preview = $('dialog .coverPreview'), image = b.querySelector('img')
        if (preview && image) preview.src = image.src
        fn(/^[0-5]$/.test(b.dataset.pick) ? Number(b.dataset.pick) : b.dataset.pick)
      }),
  )
}
function editor(o = null, ids = []) {
  const files = o ? o.trackIds : ids
  const choices = db.albums
    .filter((a) => a.cover && a.entries.some((e) => files.includes(e.trackId)))
    .reverse()
  // Songs in the list with art of their own (singles, or a cover that differs from the
  // album's), one per picture; picking one stores 'song:<cover file>'.
  const seen = new Set(choices.map((a) => a.cover))
  const songCovers = files.map((id) => tracks.get(id)).filter((t) => t?.cover && !seen.has(t.cover) && seen.add(t.cover))
  let localImage = ''
  let choice = o?.cover
    ? songCovers.some((t) => t.cover === o.cover) ? 'song:' + o.cover : null
    : choices.some((a) => a.id === o?.coverAlbum)
      ? o.coverAlbum
      : (o?.art ?? db.playlists.length % 6)
  show(
    o ? '編輯播放清單' : '建立播放清單',
    // Laid out like the album and song editors: preview, name, covers, then upload | save.
    '<section class="coverEditor playlistEditor"><img class="coverPreview" src="' + (o ? art(o) : design(choice)) + '">' +
      '<label>播放清單名稱<input id="listName" maxlength="55" placeholder="播放清單名稱" value="' + esc(o?.title || '') + '"></label>' +
      pickButtons(choice, choices, songCovers) +
      '<div class="editorActions"><button type="button" class="localImage">' + icon('download') + '上傳播放清單封面</button>' +
      label('option', '儲存', 'pill') + '</div></section>',
    () => {
      const name = $('#listName').value.trim()
      if (!name) return $('#listName').focus()
      const item = o || {
        id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join(''),
        trackIds: ids.slice(),
        art: db.playlists.length % 6,
      }
      item.title = name
      if (typeof choice === 'string' && choice.startsWith('song:')) {
        item.cover = choice.slice(5)
        item.coverAlbum = null
      } else if (choice !== null) {
        item.cover = null
        item.coverAlbum = typeof choice === 'string' ? choice : null
        if (typeof choice === 'number') item.art = choice
      }
      if (!o) db.playlists.push(item)
      modal.close()
      send('save',{playlists:db.playlists,...(localImage?{preset:{type:'playlists',id:item.id,jpeg:localImage}}:{})})
      if (!o && !ids.length) {
        go('playlists', item.id)
        chooseSongs()
      }
    },
  )
  const upload = modal.querySelector('.localImage')
  upload.onclick = () => chooseCover(url=>{
    localImage = url.split(',')[1]
    choice = null
    upload.classList.add('active')
    modal.querySelector('.coverPreview').src = url
    modal.querySelectorAll('[data-pick]').forEach(el=>el.setAttribute('aria-pressed','false'))
  })
  setupPicks(i=>{choice=i;localImage='';upload.classList.remove('active')})
  // No autofocus: on phones the keyboard would open and shrink the dialog.
}
function chooseSongs() {
  const id = subject,
    original = group('playlists', id)
  show(
    '選擇歌曲',
    '<div class="songChoices">' +
      all
        .slice()
        .reverse()
        .map((key) => {
          const t = tracks.get(key)
          return (
            '<label class="check"><input type="checkbox" value="' +
            esc(key) +
            '" ' +
            (original.trackIds.includes(key) ? 'checked' : '') +
            '>' +
            names(title(t), t.artist) +
            '</label>'
          )
        })
        .join('') +
      '</div>' +
      label('option', '儲存', 'pill'),
    () => {
      const list = group('playlists', id)
      if (!list) return modal.close()
      const selected = $$('dialog input:checked').map((c) => c.value)
      list.trackIds = [
        ...list.trackIds.filter((k) => selected.includes(k) || !tracks.has(k)),
        ...selected.filter((k) => !list.trackIds.includes(k)),
      ]
      modal.close()
      save('playlists')
    },
  )
}
function edit(anchor) {
  if (route === 'artist')
    return actionPopup(anchor, [
      ['編輯', () => editMetadata('artist',[subject],artists.find(a=>a.name===subject).art)],
      ['刪除藝人', () => removeArtist(subject)],
    ])
  const key = route,
    o = group(key, subject)
  if (key === 'albums')
    return actionPopup(anchor, [
      ['編輯', () => editMetadata('albums',[subject],art(o))],
      ['刪除專輯', () => menu('刪除「' + o.title + '」？', [
        ['只刪除專輯，保留音源', () => removeRecords([], [o.id])],
        ['連同所有音源刪除', () => removeRecords(o.entries.map(e => e.trackId), [o.id])],
      ])],
    ])
  actionPopup(anchor, [
    ['編輯', () => editor(o)],
    [
      '刪除播放清單',
      () =>
        menu('刪除「' + o.title + '」？', [
          [
            '確認刪除，保留歌曲',
            () => {
              db.playlists = db.playlists.filter((a) => a !== o)
              go('home')
              save(key)
            },
          ],
        ]),
    ],
  ])
}
function addSongs(ids) {
  show(
    '加入播放清單',
    db.playlists
      .map((o) => label('option', img(art(o)) + names(o.title, o.trackIds.length + ' 首歌曲'), 'list', o.id))
      .join('') + label('option', icon('plus') + '建立播放清單', 'pill', 'new'),
    (key) => {
      modal.close()
      if (key === 'new') return editor(null, ids)
      const o = group('playlists', key)
      const extra = ids.filter((id) => !o.trackIds.includes(id))
      if (!extra.length) return toast('歌曲已在清單中')
      o.trackIds.push(...extra)
      save('playlists')
      toast('已加入「' + o.title + '」')
    },
  )
}
let toastTimer
function toast(s) {
  const el = $('#toast')
  el.textContent = s
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), 2100)
}
function options(anchor, ids, inQueue = false, fromRow = false) {
  const items = [
    ['加入播放清單', () => addSongs(ids)],
    ['刪除音源', () => removeRecords(ids)],
  ]
  items.push(['編輯', () => editMetadata('tracks',ids,cover(tracks.get(ids[0])))])
  if (ids.length === 1) items.push(['插入下一首播放', () => playNext(ids[0])])
  if (ids.length === 1 && manySites) items.push(['音訊詳細資訊', () => showAudio(ids[0])])
  if (fromRow && ids.length === 1) {
    const t = tracks.get(ids[0])
    if (artists.some(a=>a.name===t.artist)) items.push(['跳轉到藝人',()=>go('artist',t.artist)])
    const found = db.albums.filter(a=>a.entries.some(e=>e.trackId===t.id))
    if (found.length) items.push(['跳轉到專輯',()=> found.length === 1 ? go('albums',found[0].id) : menu('跳轉到專輯',found.map(a=>[a.title,()=>go('albums',a.id)]))])
  }
  if (!inQueue && route === 'playlists') {
    const o = group(route, subject)
    items.push([
      '從這份播放清單移除',
      () =>
        menu('移出 ' + ids.length + ' 首歌曲？', [
          [
            '確認移出，保留音源',
            () => {
              o.trackIds = o.trackIds.filter((k) => !ids.includes(k))
              save('playlists')
            },
          ],
        ]),
    ])
  }
  actionPopup(anchor, items)
}
// ---- The buttons of the header and of its list of sites. Their press is always seen in full, however
// short the tap is, with the desktop's measures. A finger counts from where it lands and leaves: the
// browser's own click leaves out the tap after a quick slide (taken for one that stops a page's
// scrolling) and one that moved a little.
const PRESS_IN = 80,
  PRESS_OUT = 150
let press = null,
  finger = null,
  // The last finger that was counted here, until the next one lands.
  fingerDone = null
const counted = new Set()
const pressLeft = () => (press ? Math.max(0, press.at + PRESS_IN - performance.now()) : 0)
// The list's buttons are found by their place, not by how far the list has been drawn open.
function pressedAt(x, y) {
  const pop = !modal.open && $('.sitePopup')
  for (const b of pop ? pop.querySelectorAll('button') : []) {
    const left = x - pop.offsetLeft - pop.clientLeft - b.offsetLeft,
      top = y - pop.offsetTop - pop.clientTop + pop.scrollTop - b.offsetTop
    if (left >= 0 && left < b.offsetWidth && top >= 0 && top < b.offsetHeight) return b
  }
  return document.elementFromPoint(x, y)?.closest('header button,header .brand')
}
function endPress() {
  if (!press || press.ended) return
  const { button, small, held } = press
  press.ended = true
  setTimeout(() => {
    button.animate([{ transform: small }, {}], { duration: PRESS_OUT, easing: 'ease-out' })
    held.cancel()
  }, pressLeft())
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!e.isPrimary) return
    fingerDone = null
    const button = !e.button && pressedAt(e.clientX, e.clientY)
    finger = button && e.pointerType !== 'mouse' ? { id: e.pointerId, button } : null
    if (!button) return
    endPress()
    // As many pixels on the small round buttons as on the wide ones, or it could not be seen there.
    const small = 'scale(' + (1 - 3.4 / button.offsetWidth) + ')'
    press = { button, small, at: performance.now(), held: button.animate({ transform: small }, { duration: PRESS_IN, easing: 'ease-out', fill: 'forwards' }) }
  },
  true,
)
document.addEventListener(
  'pointerup',
  (e) => {
    endPress()
    if (e.pointerId !== finger?.id) return
    const { button } = finger
    finger = null
    counted.add(e.pointerId)
    fingerDone = { x: e.clientX, y: e.clientY, at: performance.now() }
    // What the button does can cover it or hold the screen, so its press goes first.
    // The header may be drawn anew under the finger, or before its button has been seen pressed.
    const found = () => {
      const now = pressedAt(e.clientX, e.clientY)
      return now?.dataset.a === button.dataset.a && now?.dataset.v === button.dataset.v && now
    }
    const now = !listHeld && found()
    if (now) setTimeout(() => ((!now.isConnected && found()) || now).click(), pressLeft())
  },
  true,
)
document.addEventListener(
  'pointercancel',
  () => {
    endPress()
    finger = null
  },
  true,
)
window.addEventListener('blur', endPress)
// The browser's click for a finger that was already counted. It can come late, after another finger
// landed, but tells which one it is for; where it does not, only a click at once at that place is one.
window.addEventListener(
  'click',
  (e) => {
    if (!e.isTrusted || !e.detail) return
    const near =
      fingerDone && performance.now() - fingerDone.at < 1000 && Math.hypot(e.clientX - fingerDone.x, e.clientY - fingerDone.y) <= 12
    if (!near && !counted.has(e.pointerId)) return
    e.stopImmediatePropagation()
    e.preventDefault()
  },
  true,
)
document.onclick = (e) => {
  if (performance.now() < blockClick) return
  const pin = e.target.closest('.pinCard')
  if (pin && homePins.active()) {
    if (!homePins.toggle(pin.dataset.pinId)) toast('最多釘選三個')
    draw()
    return
  }
  const row = e.target.closest('#page .row')
  if (choosing && row) {
    const id = row.dataset.v
    if (checked.has(id)) checked.delete(id)
    else checked.add(id)
    syncSelection()
    return
  }
  const b = e.target.closest('[data-a]')
  if (!b) {
    if (
      !stage.hidden &&
      stage.contains(e.target) &&
      performance.now() - knobUsed > 400 &&
      !e.target.closest('input,button,img,.meta,.timeline,.controls,.verses')
    )
      focusSong(!stage.classList.contains('immersed'))
    return
  }
  if (b.dataset.a === 'version') {
    // The logo goes home, like the desktop one.
    if (db && b.closest('header') && (route !== 'home' || !stage.hidden || modal.open)) {
      if (stage.classList.contains('immersed')) focusSong(false)
      go('home')
    }
    return
  }
  const { a, v } = b.dataset
  if (a === 'choose' || a === 'reload') return send(a)
  if (!db) return
  switch (a) {
    case 'pinMode':
      homePins.start(v)
      draw()
      break
    case 'pinConfirm':
      homePins.commit()
      draw()
      break
    case 'close':
      modal.close()
      break
    case 'back':
      back()
      break
    case 'option':
      dialogAction(v)
      break
    case 'art':
      break
    case 'dialogBack':
      dialogBack()
      break
    case 'setting':
      settingsPages[v || 'settings']()
      break
    case 'terms':
      keepLinks()
      showHistory('terms', () => (LML.downloads ? LML.downloads() : downloads()))
      break
    case 'music':
      pressMusic()
      break
    case 'download':
      if (LML.importAudio) LML.importAudio()
      else menu('加入音樂', [['下載音樂', () => downloads()], ['從檔案匯入', () => downloads(true)]])
      break
    case 'fetch':
      lyricBase = new Set(all)
      submitDownload()
      break
    case 'pickFiles':
      send('pickFiles')
      break
    case 'pauseDownload':
      togglePause()
      break
    case 'cancelDownload':
      cancelDownload()
      break
    case 'importStart':
      if (!pickedFiles.length) return submitImport()
      lyricBase = new Set(all)
      submitImport()
      break
    case 'lyrics':
      Lyrics.toggle()
      break
    case 'searchTab':
      searchCategory = v
      draw()
      return
    case 'search':
      searchCategory = 'songs'
      openSearch()
      break
    case 'queue':
      send(a)
      break
    case 'solo':
      solo = !solo
      checked.clear()
      draw()
      break
    case 'create':
      editor()
      break
    case 'chooseSongs':
      chooseSongs()
      break
    case 'select':
      toggleSelect()
      break
    case 'checkAll':
      shown.forEach((id) => checked.add(id))
      syncSelection()
      break
    case 'checkNone':
      checked.clear()
      syncSelection()
      break
    case 'bulk':
      if (checked.size) options(b, shown.filter((id) => checked.has(id)))
      break
    case 'quick':
      play(members(group('albums', v)))
      break
    case 'jump':
      modal.close()
      if (hasService) {
        send('jump', { id: v })
        immerse(v)
      } else initialPlay('jump', v)
      break
    case 'edit':
      edit(b)
      break
    case 'options':
      options(b, [v], !!b.closest('.queueRows'), true)
      break
    case 'stageMore':
      if (tracks.has(current)) options(b, [current], false, true)
      break
    case 'remix':
      remix()
      draw()
      break
    case 'song':
      play(shown, v)
      break
    case 'playAll':
      play(route === 'home' ? all : shown, null, randomStart)
      break
    case 'shuffleAll':
      randomStart = !randomStart
      syncStart()
      break
    case 'expand':
      stage.hidden = false
      motion()
      break
    case 'shuffle':
      random = !random
      pendingOrder = null
      modes()
      send(a)
      break
    case 'repeat':
      repeat = (repeat + 1) % 3
      modes()
      send(a)
      break
    case 'coverToggle':
      // Hidden under the lyrics or in immersion, the cover is no button.
      if (stage.matches('.sing,.immersed')) break
      flashCover()
      if (hasService) send('toggle')
      else initialPlay('toggle')
      break
    case 'toggle':
    case 'next':
    case 'prev':
      if (!hasService) initialPlay(a)
      else send(a)
      break
    default:
      go(a, v)
  }
}

// Delay taking over touch scrolling until a long press has selected a row.
let drag = null,
  blockClick = 0
function finishDrag(cancel = false) {
  const d = drag
  if (!d) return
  clearTimeout(d.timer)
  drag = null
  if (!d.ghost) return
  d.ghost.remove()
  d.row.classList.remove('grabbing')
  blockClick = performance.now() + 350
  if (!cancel && d.row.isConnected && d.from !== Array.from(d.parent.children).indexOf(d.row)) {
    const ids = Array.from(d.parent.children, (r) => r.dataset.v)
    if (d.row.classList.contains('album')) {
      db.albums=orderedCards(d,db.albums.slice().reverse(),'albums',id=>group('albums',id)).reverse()
      save('albums')
    } else if (d.lists) {
      db.playlists = orderedCards(d,db.playlists,'playlists',id=>group('playlists',id))
      save('playlists')
    } else if (route === 'albums') {
      const album = group('albums', subject)
      let n = 0
      album.entries = album.entries.map((e, i) => ({
        trackId: ids.includes(e.trackId) ? ids[n++] : e.trackId, number: i + 1
      }))
      save('albums')
    } else if (route === 'playlists') {
      const list = group('playlists', subject)
      let n = 0
      list.trackIds = list.trackIds.map(id => ids.includes(id) ? ids[n++] : id)
      save('playlists')
    }
  }
  draw()
}
main.addEventListener(
  'touchstart',
  (e) => {
    if (drag) finishDrag(true)
    if (homePins.active() || choosing || modal.open || e.touches.length !== 1 || e.target.closest('.artistLink,.dots')) return
    const row = e.target.closest(sortableRows)
    if (!row) return
    const t = e.touches[0],
      parent = row.parentElement
    const d = (drag = {
      row,
      parent,
      lists: parent.matches('.sortLists,.homeLists'),
      from: Array.from(parent.children).indexOf(row),
      x: t.clientX,
      y: t.clientY,
    })
    d.timer = setTimeout(() => {
      if (!row.isConnected || d !== drag) return
      const rect = row.getBoundingClientRect()
      d.left=d.x-rect.left
      d.offset = d.y - rect.top
      d.ghost = row.cloneNode(true)
      d.ghost.classList.add('ghost')
      Object.assign(d.ghost.style, { left: rect.left + 'px', width: rect.width + 'px', top: rect.top + 'px' })
      document.body.append(d.ghost)
      row.classList.add('grabbing')
      function reposition() {
        if (d !== drag) return
        moveSortingItem(d,main)
      }
      d.reposition = reposition
      function move() {
        if (d !== drag) return
        reposition()
        requestAnimationFrame(move)
      }
      move()
    }, 330)
  },
  { passive: true },
)
main.addEventListener(
  'touchmove',
  (e) => {
    if (!drag) return
    const t = e.touches[0]
    if (!drag.ghost) {
      if (Math.hypot(t.clientX - drag.x, t.clientY - drag.y) > 8) finishDrag(true)
      return
    }
    if (e.cancelable) e.preventDefault()
    drag.x = t.clientX
    drag.y = t.clientY
    drag.reposition()
  },
  { passive: false },
)
main.addEventListener('touchend', () => finishDrag())
main.addEventListener('touchcancel', () => finishDrag(true))
main.addEventListener('contextmenu', (e) => e.preventDefault())
window.addEventListener('blur', () => finishDrag(true))

let seekUntil = 0
function seekMobile(ms) {
  seekUntil = performance.now() + 650
  position = ms
  sampledAt = performance.now()
  clearMotion()
  progress(ms / Math.max(1, duration))
  if (hasService) send('seek', { ms })
  else send('play', { ids: initialOrder(), id: current, offset: ms, paused: true, repeat, shuffle: random })
}
function focusSong(on) {
  stage.classList.toggle('immersed', on)
  send('focus', { on })
  easeMotion()
}
new MutationObserver(() => {
  if (stage.hidden && stage.classList.contains('immersed')) focusSong(false)
  send('rotation', { open: !stage.hidden })
}).observe(stage, { attributes: true, attributeFilter: ['hidden'] })
function updateNames() {
  send('save', { tracks: db.tracks, albums: db.albums, artistCovers: db.artistCovers })
}
function changeArtist(name, next) {
  const key = next || '未指定藝人'
  for (const record of [...db.tracks, ...db.albums]) if (record.artist === name) record.artist = key
  if (next && !db.artistCovers[next] && db.artistCovers[name]) db.artistCovers[next] = db.artistCovers[name]
  if (name !== key) delete db.artistCovers[name]
  homePins.renameArtist(name,next)
  if (next) { subject = next; route = 'artist'; main.scrollTop = 0 }
  else go('home')
  updateNames()
}
function removeArtist(name) {
  menu('刪除「' + name + '」？', [
    ['保留音源與專輯，改為未指定藝人', () => changeArtist(name, '')],
    [
      '從曲庫移除歌曲與專輯',
      () =>
        removeRecords(
          [...new Set([
            ...db.tracks.filter(t => t.artist === name).map(t => t.id),
            ...db.albums.filter(a => a.artist === name).flatMap(a => a.entries.map(e => e.trackId)),
          ])],
          db.albums.filter((a) => a.artist === name).map((a) => a.id),
        ),
    ],
  ])
}
function removeRecords(ids, albums = []) {
  menu(ids.length ? '確認永久刪除音源及所有歌曲引用？' : '確認移除專輯（保留音源）？', [
    [
      ids.length ? '確認刪除音源' : '確認移除專輯',
      () => {
        db.tracks = db.tracks.filter((t) => !ids.includes(t.id))
        db.albums = db.albums.filter((a) => !albums.includes(a.id))
        db.singles = db.singles.filter((id) => !ids.includes(id))
        for (const a of db.albums) a.entries = a.entries.filter((e) => !ids.includes(e.trackId))
        if (ids.length) db.albums = db.albums.filter(a => a.entries.length)
        for (const l of db.playlists) {
          l.trackIds = l.trackIds.filter((id) => !ids.includes(id))
          if (!db.albums.some(a => a.id === l.coverAlbum)) l.coverAlbum = null
        }
        for (const t of db.tracks)
          if (!db.singles.includes(t.id) && !db.albums.some((a) => a.entries.some((e) => e.trackId === t.id)))
            db.singles.push(t.id)
        if ((route === 'albums' && !db.albums.some(a=>a.id===subject)) ||
            (route === 'artist' && !db.tracks.some(t=>t.artist===subject) && !db.albums.some(a=>a.artist===subject))) go('home')
        send('deleteRecords', { tracks: db.tracks, albums: db.albums, singles: db.singles, playlists: db.playlists, ids })
      },
    ],
  ])
}

let busy = false,
  downloadState = ''
// Songs that appeared since a download started are the ones it brought in: tidy their video
// titles, then look up lyrics. iPhone saves before it reports done, Android after, so both
// the done report and the next library update ask.
function downloaded() {
  if (!lyricBase) return false
  const fresh = all.filter((id) => !lyricBase.has(id))
  if (!fresh.length) return false
  lyricBase = null
  setTimeout(() => {
    tidyDownloads(fresh)
    autoLyrics(fresh)
  }, 0)
  return true
}
function downloadProgress(text, done = false, ok = false, percent = null) {
  if (done) downloaded()
  downloadState = text
  busy = !done
  if (done && running) wantLyrics(tracks.get(current))
  // A cancelled download or import stops the bar where it was, in grey.
  const cancelled = done && downloadCancelling
  if (done) downloadPaused = downloadCancelling = false
  if ($('#status')) $('#status').textContent = pausedText(text)
  const bar=$('#downloadProgressBar')
  if (bar) {
    bar.hidden = false
    // A failed download stops the bar where it was, in red, instead of running on.
    const failed = done && !ok
    bar.classList.toggle('failed', failed && !cancelled)
    bar.classList.toggle('cancelled', cancelled)
    if (failed) { if (!bar.hasAttribute('value')) bar.value = 100 }
    else if (done) bar.value = 100
    else if (percent != null) bar.value = percent
    else bar.removeAttribute('value')
  }
  showPause()
  const start = modal.open && modal.querySelector('[data-a=fetch],[data-a=importStart]')
  if (done && start) {
    if (ok) modal.close()
    else {
      $('dialog fieldset').disabled = false
      $('dialog fieldset').hidden = false
      start.disabled = start.hidden = false
    }
  }
  if (done) toast(text)
}
