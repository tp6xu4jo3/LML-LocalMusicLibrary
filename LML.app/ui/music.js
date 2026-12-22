'use strict'
// The YouTube Music tab. The Windows app draws the site in its own view under the header and slides
// it in; this page slides away beside it. The header button leads there and back.
const musicButton = $('[data-a=music]')
let inMusic = false,
  holes = '[]'
const musicTop = () => Math.round($('header').getBoundingClientRect().height * devicePixelRatio)
function switchMusic(on = !inMusic) {
  if (on !== inMusic) send('music', { on, top: musicTop() })
}
// The app says when the slide starts, so both halves move together.
function musicShown(on) {
  inMusic = on
  if (on) placeMusicWait()
  if (on) document.activeElement?.blur()
  document.body.classList.toggle('inMusic', on)
  document.body.classList.toggle('underSite', on)
  for (const part of $$('main,footer,#stage,.selectionTools')) part.inert = on
  musicButton.innerHTML = on ? '<img src="mark.png" alt="">' : musicIcon
  musicButton.title = on ? '回到 LML' : 'YouTube Music'
  musicButton.setAttribute('aria-label', musicButton.title)
  cutHoles()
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
musicShown(false)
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
    if (a ? !['music', 'download', 'min', 'max', 'close'].includes(a) : e.target.closest('.brand,.search'))
      switchMusic(false)
  },
  true,
)
query.addEventListener('focus', () => switchMusic(false))
audio.addEventListener('play', () => send('musicPause'))
window.addEventListener('resize', () => {
  if (!inMusic) return
  placeMusicWait()
  send('musicTop', { top: musicTop() })
  cutHoles()
})
