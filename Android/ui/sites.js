'use strict'
// The music sites. The app draws each one below this page (MusicTab.java, MusicTab.swift) and slides
// it in while the page's own part slides out. The page stays on top, so its windows open over the
// site. The site is shown as it is: LML neither reads it nor controls it. An app without LML.site
// has YouTube Music alone.
const manySites = !!LML.site,
  hasTab = manySites || !!LML.music
const defaultSites = [
  {
    id: 'ytm',
    name: 'YouTube Music',
    url: 'https://music.youtube.com/',
  },
  // Spotify can be added by hand: it does not let people sign in from an app's web view.
  { id: 'streetvoice', name: '街聲', url: 'https://streetvoice.com/' },
]
const hostOf = (s) => new URL(s.url).host
let siteList = (() => {
  if (!manySites) return defaultSites.slice(0, 1)
  try {
    const kept = JSON.parse(localStorage.sites).filter((s) => s.id && s.name && /^https:/.test(s.url) && hostOf(s))
    if (kept.length) return kept
  } catch {}
  return structuredClone(defaultSites)
})()
const siteById = (id) => siteList.find((s) => s.id === id)
const siteIcons = {}
let openSite = '',
  iconsWanted = false
function saveSites(list) {
  for (const old of siteList)
    if (list.find((s) => s.id === old.id)?.url !== old.url) send('siteForget', { id: old.id })
  siteList = list
  localStorage.sites = JSON.stringify(list)
  iconsWanted = false
  wantIcons()
}
// The app keeps the icons. fetch: also look for the ones it has not got.
function wantIcons(fetch = false) {
  if (!manySites || iconsWanted) return
  iconsWanted = fetch
  send('siteIcons', { hosts: [...new Set(siteList.map(hostOf))], fetch })
}
function siteIconKept(host, file) {
  if (siteIcons[host] === file) return
  siteIcons[host] = file
  for (const el of $$('.siteMark')) if (el.dataset.host === host) el.innerHTML = siteFace(siteById(el.dataset.site))
  placeSites()
}
// A site's own icon, or its name until there is one.
function siteFace(s) {
  const file = s && siteIcons[hostOf(s)]
  return file ? '<img draggable="false" alt="" src="' + esc(file) + '">' : '<span>' + esc(s?.name || '') + '</span>'
}
const siteMark = (s) =>
  s ? '<span class="siteMark" data-site="' + esc(s.id) + '" data-host="' + esc(hostOf(s)) + '">' + siteFace(s) + '</span>' : ''

// ---- The tab and its button.
const musicTop = () => Math.round($('header').getBoundingClientRect().height * devicePixelRatio)
// The button leads to the first site.
const homeSite = () => siteList[0]
const openList = () => $('.sitePopup:not(.peek)')
// The small arrow says that sliding down from the button leads to the other sites.
paths.note = 'M9 17.5V6l11-2.5v11.5M9 17.5a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0M20 15a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0'
const musicFace = () =>
  openList()
    ? icon('x')
    : (inMusic ? '<img src="mark.png" alt="">' : icon('note')) + (manySites ? '<svg class="more" viewBox="0 0 44 44"><path d="M17.5 33.5l4.5 3 4.5-3"/></svg>' : '')
const musicLabel = () => (openList() ? '收起網站清單' : inMusic ? '回到 LML' : homeSite().name)
const musicButton = () =>
  hasTab ? '<button data-a="music" class="music" aria-label="' + esc(musicLabel()) + '">' + musicFace() + '</button>' : ''
function paintMusicButton() {
  const b = $('#tools .music')
  if (!b) return
  b.innerHTML = musicFace()
  b.setAttribute('aria-label', musicLabel())
}
// The site form shared with the desktop repaints the button under this name.
const nameMusicButton = paintMusicButton
// The site asked for last: the one shown, or on its way.
let headed = ''
function switchMusic(on = !inMusic, id = '') {
  const show = (...a) => (manySites ? LML.site(...a) : LML.music(a[0], a[1]))
  if (!on) {
    if (inMusic || headed) show(false, musicTop(), '', '')
    headed = ''
    return
  }
  const s = siteById(id) || homeSite()
  if (inMusic && openSite === s.id && headed === s.id) return
  headed = s.id
  placeMusicWait(s.name)
  show(true, musicTop(), s.id, s.url)
}
let tapped = false
function pressMusic() {
  if (listHeld) return
  if (openList()) return hideSites()
  tapped = !inMusic
  switchMusic()
}
// The app says when the slide starts, so both halves move together.
function musicShown(on, id = 'ytm') {
  inMusic = on
  openSite = headed = on ? id : ''
  if (on) placeMusicWait(siteById(id)?.name)
  if (on) document.activeElement?.blur()
  document.body.classList.add('seeThrough')
  document.body.classList.toggle('inMusic', on)
  for (const part of $$('main,footer,#stage,.selectionTools')) part.inert = on
  if (!on) {
    hideSites()
    // The search was opened from the tab: only now can its field take the keyboard.
    const field = route === 'results' && !subject && page.querySelector('.searchBar input')
    if (field) {
      field.blur()
      field.focus()
    }
  }
  // A tap that opens the tab shows for a moment where else it could lead.
  if (on && tapped && manySites && siteList.length > 1 && !openList()) showSites(true)
  tapped = false
  paintMusicButton()
  markOpenSite()
  motion()
}
if (hasTab) {
  // Touches below the header go to the site, unless one of LML's windows is open over it.
  let covered = false
  const watch = new MutationObserver(() => {
    const on = modal.open || !!$('.actionPopup:not(.peek)')
    if (on !== covered) LML.musicCover((covered = on))
  })
  watch.observe(document.body, { childList: true })
  watch.observe(modal, { attributes: true, attributeFilter: ['open'] })
  window.addEventListener('resize', () => {
    sitePop()?.remove()
    paintMusicButton()
    if (!inMusic) return
    const s = siteById(openSite)
    placeMusicWait(s?.name)
    if (!manySites) LML.music(true, musicTop())
    else if (s) LML.site(true, musicTop(), s.id, s.url)
  })
  // Downloads open over the site. The rest of the header belongs to LML and comes back first.
  document.addEventListener(
    'click',
    (e) => {
      const a = inMusic && e.target.closest('header [data-a]')?.dataset.a
      if (a && a !== 'music' && a !== 'download') switchMusic(false)
    },
    true,
  )
}

// ---- The list of sites below the button. A tap that opens the tab shows it for a moment (peek);
// holding the button or sliding down from it opens it to stay, with LML on top. Letting go over an
// icon chooses nothing: a site is opened by a tap of its own.
let peekTimer,
  listPress = null,
  // The press that opened the list does nothing more when it ends.
  listHeld = false
const sitePop = () => $('.sitePopup')
function onSites(e) {
  const pop = sitePop(),
    x = e.clientX - pop?.offsetLeft,
    y = e.clientY - pop?.offsetTop
  return x >= 0 && y >= 0 && x < pop.offsetWidth && y < pop.offsetHeight
}
const markOpenSite = () => $$('.sitePopup button').forEach((b) => b.classList.toggle('here', b.dataset.v === openSite))
function showSites(peek = false) {
  clearTimeout(peekTimer)
  $$('.actionPopup').forEach((p) => p.remove())
  wantIcons(true)
  const pop = document.createElement('section')
  pop.className = 'actionPopup sitePopup' + (peek ? ' peek' : '')
  pop.setAttribute('role', 'menu')
  pop.innerHTML =
    (peek ? '' : '<button role="menuitem" data-v="" aria-label="LML"><img class="own" draggable="false" alt="" src="mark.png"></button>') +
    siteList
      .map((s) => '<button role="menuitem" data-v="' + esc(s.id) + '" aria-label="' + esc(s.name) + '">' + siteMark(s) + '</button>')
      .join('')
  document.body.append(pop)
  // A finger that moves a little on its button scrolls nothing.
  if (pop.scrollHeight <= pop.clientHeight) pop.style.touchAction = 'none'
  placeSites()
  markOpenSite()
  paintMusicButton()
  if (peek) {
    peekTimer = setTimeout(hideSites, 1500)
    pop.onpointerdown = () => clearTimeout(peekTimer)
    pop.onpointerup = pop.onpointercancel = () => (peekTimer = setTimeout(hideSites, 1500))
  }
  pop.onclick = (e) => {
    e.stopPropagation()
    const b = e.target.closest('button')
    if (b) pickSite(b.dataset.v)
  }
}
function placeSites() {
  const pop = sitePop(),
    button = $('#tools .music')
  if (!pop || !button || pop.matches('.leaving')) return
  const r = button.getBoundingClientRect()
  pop.style.top = r.bottom + 8 + 'px'
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px'
  // The site can be used beside the short look: only these touches stay with LML.
  const box = [pop.offsetLeft, pop.offsetTop, pop.offsetLeft + pop.offsetWidth, pop.offsetTop + pop.offsetHeight]
  if (pop.matches('.peek')) LML.siteHole(...box.map((n) => Math.round(n * devicePixelRatio)))
}
function hideSites() {
  clearTimeout(peekTimer)
  const pop = sitePop()
  if (!pop || pop.matches('.leaving')) return
  const gone = () => {
    if (!pop.isConnected) return
    pop.remove()
    if (!sitePop()) LML.siteHole(0, 0, 0, 0)
  }
  // Sliding away, it no longer counts as open, but a tap that still meets it is not lost to the site.
  pop.classList.add('peek', 'leaving')
  pop.onanimationend = gone
  setTimeout(gone, 700)
  paintMusicButton()
}
function pickSite(id) {
  switchMusic(!!id, id)
  // The list stays until the button's press has been seen.
  clearTimeout(peekTimer)
  peekTimer = setTimeout(hideSites, PRESS_OUT)
}
if (manySites) {
  const open = (p) => {
    clearTimeout(p.timer)
    p.open = listHeld = true
    showSites()
  }
  document.addEventListener('pointerdown', (e) => {
    const on = e.target.closest('#tools .music')
    listHeld = false
    if (openList() && !on && !onSites(e)) hideSites()
    if (!on || openList() || !e.isPrimary) return
    const p = (listPress = { id: e.pointerId, y: e.clientY, open: false })
    p.timer = setTimeout(() => listPress === p && open(p), 420)
  })
  document.addEventListener('pointermove', (e) => {
    const p = listPress
    if (!p || e.pointerId !== p.id) return
    if (!p.open && e.clientY - p.y > 14) open(p)
  })
  document.addEventListener('pointerup', (e) => {
    const p = listPress
    if (!p || e.pointerId !== p.id) return
    clearTimeout(p.timer)
    listPress = null
    // A click of the same press comes at once.
    if (p.open) setTimeout(() => (listHeld = false), 50)
  })
  document.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== listPress?.id) return
    clearTimeout(listPress.timer)
    listPress = null
  })
  $('header').addEventListener('contextmenu', (e) => e.preventDefault())
}
