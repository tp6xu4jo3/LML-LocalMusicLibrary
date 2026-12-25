'use strict'
// The music sites. The Windows app draws each in a view of its own under the header and slides it
// in; this page slides away beside it. The header button leads to the first and back, and lists
// them all under the pointer.
const musicButton = $('[data-a=music]')
const defaultSites = [
  {
    id: 'ytm',
    name: 'YouTube Music',
    url: 'https://music.youtube.com/',
  },
  { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/' },
  { id: 'streetvoice', name: '街聲', url: 'https://streetvoice.com/' },
]
const hostOf = (s) => new URL(s.url).host
let siteList = (() => {
  try {
    const kept = JSON.parse(localStorage.sites).filter((s) => s.id && s.name && /^https:/.test(s.url) && hostOf(s))
    if (kept.length) return kept
  } catch {}
  return structuredClone(defaultSites)
})()
const siteById = (id) => siteList.find((s) => s.id === id)
const siteIcons = {}
let inMusic = false,
  openSite = '',
  iconsWanted = false,
  holes = '[]'
function saveSites(list) {
  for (const old of siteList)
    if (list.find((s) => s.id === old.id)?.url !== old.url) send('siteForget', { id: old.id })
  siteList = list
  localStorage.sites = JSON.stringify(list)
  iconsWanted = false
  wantIcons()
}
function wantIcons(fetch = false) {
  if (iconsWanted) return
  iconsWanted = fetch
  send('siteIcons', { value: JSON.stringify([...new Set(siteList.map(hostOf))]), ...(fetch ? { fetch } : {}) })
}
function siteIconKept(host, file) {
  siteIcons[host] = file
  for (const el of $$('.siteMark')) if (el.dataset.host === host) el.outerHTML = siteMark(siteById(el.dataset.site))
}
// A site's own icon, or its name until there is one.
function siteMark(s) {
  if (!s) return ''
  const file = siteIcons[hostOf(s)]
  return (
    '<span class="siteMark" data-site="' + esc(s.id) + '" data-host="' + esc(hostOf(s)) + '">' +
    (file ? '<img draggable="false" alt="" src="' + esc(file) + '">' : '<span>' + esc(s.name) + '</span>') + '</span>'
  )
}
const musicTop = () => Math.round($('header').getBoundingClientRect().height * devicePixelRatio)
// The button leads to the site that is playing, or else to the first one.
let sitePlayed = ''
const homeSite = () => siteById(sitePlayed) || siteList[0]
const nameMusicButton = () => musicButton.setAttribute('aria-label', inMusic ? '回到 LML' : homeSite().name)
function switchMusic(on = !inMusic, id = '') {
  if (!on) return inMusic && send('music', { on, top: musicTop() })
  const s = siteById(id) || homeSite()
  // Always passed on, even for the site shown now: the app may still be on its way to another.
  placeMusicWait(s.name)
  send('music', { on, top: musicTop(), id: s.id, url: s.url })
}
// The app says when the slide starts, so both halves move together.
function musicShown(on, id = '') {
  inMusic = on
  openSite = on ? id : ''
  if (on) placeMusicWait(siteById(id)?.name)
  if (on) document.activeElement?.blur()
  document.body.classList.toggle('inMusic', on)
  document.body.classList.toggle('underSite', on)
  for (const part of $$('main,footer,#stage,.selectionTools')) part.inert = on
  musicButton.innerHTML = on ? '<img src="mark.png" alt="">' : musicIcon
  nameMusicButton()
  markOpenSite()
  cutHoles()
}
// ---- The list of sites that drops from the header button.
let sitePopTimer
const sitePop = () => $('.sitePopup')
const markOpenSite = () => $$('.sitePopup button').forEach((b) => b.classList.toggle('here', b.dataset.v === openSite))
function showSites() {
  clearTimeout(sitePopTimer)
  if (sitePop()) return
  $('.actionPopup')?.remove()
  wantIcons(true)
  const pop = document.createElement('section')
  pop.className = 'actionPopup sitePopup'
  pop.setAttribute('role', 'menu')
  pop.innerHTML = siteList
    .map((s) => '<button role="menuitem" data-v="' + esc(s.id) + '" title="' + esc(s.name) + '" aria-label="' + esc(s.name) + '">' + siteMark(s) + '</button>')
    .join('')
  document.body.append(pop)
  const r = musicButton.getBoundingClientRect()
  pop.style.top = r.bottom + 8 + 'px'
  pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px'
  markOpenSite()
  cutHoles()
  pop.onpointerenter = () => clearTimeout(sitePopTimer)
  pop.onpointerleave = hideSites
  pop.onclick = (e) => {
    e.stopPropagation()
    const button = e.target.closest('button')
    if (!button) return
    switchMusic(true, button.dataset.v)
    // The list stays until the button's press has been seen.
    const wait = pressLeft(button)
    setTimeout(() => pop.remove(), e.detail ? wait + pressOut : 0)
  }
}
function hideSites() {
  clearTimeout(sitePopTimer)
  sitePopTimer = setTimeout(() => sitePop()?.remove(), 260)
}
musicButton.onpointerenter = () => {
  clearTimeout(sitePopTimer)
  sitePopTimer = setTimeout(showSites, sitePop() ? 0 : 130)
}
musicButton.onpointerleave = hideSites
// The keyboard's way to the list; Enter still goes where a click does.
musicButton.onkeydown = (e) => {
  if (e.key !== 'ArrowDown') return
  e.preventDefault()
  showSites()
  sitePop().querySelector('button').focus()
}
// The site's view covers this page, so windows opened from its tab show through holes cut in it.
function cutHoles() {
  const shown = inMusic ? [modal.open && modal, ...$$('.actionPopup'), !$('#toast').hidden && $('#toast')] : []
  const next = JSON.stringify(
    shown.filter(Boolean).map((el) => {
      const r = el.getBoundingClientRect(),
        round = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2)
      return [r.left, r.top, r.width, r.height, round].map((n) => Math.round(n * devicePixelRatio))
    }),
  )
  if (next !== holes) send('musicHoles', { value: (holes = next) })
}
// Only one of them is heard at a time.
function sitePlaying(id) {
  audio.pause()
  sitePlayed = id
  nameMusicButton()
}
musicShown(false)
wantIcons()
const holeWatch = new MutationObserver(cutHoles)
holeWatch.observe(document.body, { childList: true })
holeWatch.observe(modal, { childList: true, attributes: true, attributeFilter: ['open'] })
holeWatch.observe($('#toast'), { childList: true, attributes: true, attributeFilter: ['hidden'] })
new ResizeObserver(cutHoles).observe(modal)
// Clicking the site takes the focus from this page: close an open menu, as a click here would.
window.addEventListener('blur', () => {
  if (inMusic) $$('.actionPopup').forEach((pop) => pop.remove())
})
// Downloads open over the site. Everything else in the header belongs to LML and comes back first.
document.addEventListener(
  'click',
  (e) => {
    if (!inMusic || !e.target.closest('header')) return
    const a = e.target.closest('[data-a]')?.dataset.a
    if (a ? !['music', 'download', 'mini', 'min', 'max', 'close'].includes(a) : e.target.closest('.brand,.search'))
      switchMusic(false)
  },
  true,
)
query.addEventListener('focus', () => switchMusic(false))
audio.addEventListener('play', () => {
  send('musicPause')
  sitePlayed = ''
  nameMusicButton()
})
window.addEventListener('resize', () => {
  if (!inMusic || !mini.hidden || document.body.matches('.inMini,.swapping')) return
  placeMusicWait()
  send('musicTop', { top: musicTop() })
  cutHoles()
})
