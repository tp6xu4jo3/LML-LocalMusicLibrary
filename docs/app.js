'use strict'
let mx = 0.7,
  my = 0.5
document.onpointermove = (e) => {
  mx = e.clientX / innerWidth
  my = e.clientY / innerHeight
  const el = e.target.closest('.album')
  if (el) {
    const b = el.getBoundingClientRect()
    el.style.setProperty('--rx', ((e.clientY - b.y) / b.height - 0.5) * -9 + 'deg')
    el.style.setProperty('--ry', ((e.clientX - b.x) / b.width - 0.5) * 10 + 'deg')
  }
}
audio.addEventListener('seeking', resetDrums)
audio.addEventListener('emptied', resetDrums)
audio.addEventListener('pause', resetDrums)
function animate(ms) {
  requestAnimationFrame(animate)
  if (document.hidden) return
  // Sample short attacks even on frames skipped by the canvas render limit.
  if (analyser && !audio.paused && !audio.seeking && audio.readyState >= 2) detectDrums(ms)
  if (ms - lastFrame < (audio.paused ? 42 : 22)) return
  const compact = !mini.hidden,
    hero = !compact && stage.hidden
  const canvas = compact ? $('#mini canvas') : hero ? $('.hero canvas') : $('#stage canvas')
  if (!canvas || !canvas.clientWidth) return
  const dt = Math.min(80, ms - lastFrame)
  lastFrame = ms
  spectrum(dt, ms)
  phase += dt * (0.00048 + bass * 0.0006 + mid * 0.00095 + pulse * 0.0012)
  px += (mx - px) * 0.065
  py += (my - py) * 0.065
  const d = Math.min(devicePixelRatio, 1.6),
    w = canvas.clientWidth,
    h = canvas.clientHeight,
    g = canvas.getContext('2d')
  if (canvas.width !== Math.floor(w * d) || canvas.height !== Math.floor(h * d)) {
    canvas.width = w * d
    canvas.height = h * d
  }
  g.setTransform(d, 0, 0, d, 0, 0)
  g.clearRect(0, 0, w, h)
  if (!hero) return drawImmersion(g, w, h, compact, ms)
  drawLibraryWave(g, w, h, dt, ms)
}
// A continuous colour loop shared by both open ribbons. Silver is a fine highlight.
// Draw only the draggable thumb. Keep native wheel, touch and keyboard scrolling.
function overlayScroll(box, content = box) {
  const thumb = document.createElement('span')
  thumb.className = 'scrollThumb'
  thumb.setAttribute('aria-hidden', 'true')
  const inset = box === modal ? 14 : 5
  let travel = 0,
    range = 0,
    dragStart = null
  function position() {
    if (!range) return
    const scroll = Math.min(range, Math.max(0, box.scrollTop))
    thumb.style.top = scroll + inset + (travel * scroll) / range + 'px'
  }
  function measure() {
    // Exclude the old thumb from scrollHeight when the list shrinks.
    thumb.style.top = '0'
    const height = box.clientHeight
    range = Math.max(0, box.scrollHeight - height)
    const space = height - inset * 2
    if (!range || space <= 0) {
      thumb.remove()
      return
    }
    const length = Math.min(space * 0.85, Math.max(28, (space * height) / box.scrollHeight))
    travel = space - length
    thumb.style.height = length + 'px'
    if (thumb.parentNode !== box) box.append(thumb)
    position()
  }
  thumb.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || !travel) return
    e.preventDefault()
    dragStart = { id: e.pointerId, y: e.clientY, scroll: box.scrollTop }
    thumb.setPointerCapture(e.pointerId)
    thumb.classList.add('held')
  }
  thumb.onpointermove = (e) => {
    if (e.pointerId !== dragStart?.id || !travel) return
    box.scrollTop = dragStart.scroll + ((e.clientY - dragStart.y) * range) / travel
    position()
  }
  thumb.onlostpointercapture = () => {
    dragStart = null
    thumb.classList.remove('held')
  }
  box.addEventListener('scroll', position, { passive: true })
  const sizes = new ResizeObserver(measure)
  sizes.observe(box)
  if (content !== box) sizes.observe(content)
  else {
    const changes = new MutationObserver((records) => {
      if (
        records.some(
          (r) => r.type === 'attributes' || [...r.addedNodes, ...r.removedNodes].some((n) => n !== thumb),
        )
      )
        measure()
    })
    changes.observe(box, { childList: true, subtree: true, attributeFilter: ['open', 'hidden'] })
    box.addEventListener('load', measure, true)
  }
}
overlayScroll($('main'), page)
overlayScroll(modal)
overlayScroll(flyout)
requestAnimationFrame(animate)
send('scan')
