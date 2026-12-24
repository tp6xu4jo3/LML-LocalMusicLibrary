'use strict'
const ctx = { sampleRate: 48000 },
  fft = new Uint8Array(1024),
  smooth = new Float32Array(1024)
const audio = { paused: true, seeking: false, readyState: 4 }
drum.bins = new Float32Array(1024)
drum.sensor = { fftSize: 2048, getFloatFrequencyData() {} }
const analyser = { fftSize: 2048, getByteFrequencyData() {} }
let foreground = false,
  raf = 0,
  visibleCanvas = null,
  analyzing = false,
  lastSample = 0,
  easing = false
function samples() {
  const frame = LML.frame()
  if (!frame) {
    fft.fill(0)
    drum.bins.fill(-128)
    return true
  }
  const [rate, data] = frame.split(':')
  ctx.sampleRate = +rate
  const bytes = atob(data)
  for (let i = 0; i < 1024; i++) {
    const db = (drum.bins[i] = bytes.charCodeAt(i) * 0.5 - 128)
    smooth[i] = smooth[i] * 0.45 + 0.55 * Math.pow(10, db / 20)
    fft[i] = Math.min(255, Math.max(0, ((20 * Math.log10(smooth[i]) + 100) * 255) / 70))
  }
  return true
}
// The lines fall back to rest from where they are; only what was heard is forgotten.
function clearMotion() {
  resetDrums()
  smooth.fill(0)
  fft.fill(0)
  lastSample = 0
}
function motion() {
  const canvas =
    foreground && !document.hidden && !document.querySelector('dialog').open && !document.body.matches('.inMusic')
      ? document.querySelector('#stage:not([hidden]) canvas') || document.querySelector('.hero canvas')
      : null
  const shown =
    canvas && canvas.getBoundingClientRect().bottom > document.querySelector('header').offsetHeight
  visibleCanvas = shown ? canvas : null
  // Song mode without its moving lines has nothing to listen for.
  const active = !!visibleCanvas && !audio.paused && !(stageStill && canvas.closest('#stage'))
  if (analyzing !== active) {
    analyzing = active
    LML.visual(active)
    clearMotion()
  }
  if (!visibleCanvas) {
    cancelAnimationFrame(raf)
    raf = 0
    return
  }
  if (!raf) raf = requestAnimationFrame(paint)
}
// Keep one full-size bitmap and ease the geometry, including during system bar changes.
function songFrame(c, w, h, dt) {
  const full = c.parentElement.matches('.immersed,.verseFull')
  const scene = c.parentElement.querySelector('.scene')
  const target = full
    ? {x:w/2, y:h/2, size:Math.min(w*.77,h*.46), stretch:Math.min(1.55, Math.max(1,w/h))}
    : {x:scene.offsetLeft + scene.offsetWidth*.5, y:scene.offsetTop + scene.offsetHeight*.48,
       size:Math.min(scene.offsetWidth*.49, scene.offsetHeight*.85), stretch:1}
  const frame = c.frame ||= target
  easing = false
  for (const k in target) {
    frame[k] += (target[k] - frame[k]) * (1 - Math.exp(-dt/105))
    if (Math.abs(target[k] - frame[k]) > (k === 'stretch' ? 0.002 : 0.5)) easing = true
  }
  return frame
}
function paint(ms) {
  raf = 0
  if (!foreground || document.hidden || !visibleCanvas) return
  raf = requestAnimationFrame(paint)
  if (analyzing && ms - lastSample >= 14) {
    lastSample = ms
    if (samples()) detectDrums(ms)
  }
  // Full frame rate while the art is zooming in or out of immersion, so the move stays smooth.
  if (!easing && ms - lastFrame < (audio.paused && ms - settle.at > 420 ? 42 : 22)) return
  const dt = Math.min(80, ms - lastFrame)
  lastFrame = ms
  spectrum(dt, ms)
  phase += dt * (0.00048 + bass * 0.0006 + mid * 0.00095 + pulse * 0.0012)
  const c = visibleCanvas,
    w = c.clientWidth,
    h = c.clientHeight,
    g = c.getContext('2d')
  if (!w || !h) return
  // Entering immersion hides the system bars, which resizes the page on every frame of their
  // animation. The bitmap is sized for the whole screen, so that never needs a new one; it is
  // drawn scaled to fit, and only a rotation (once the size holds still) reallocates it.
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height)
  const sw = Math.max(w, w > h ? long : short), sh = Math.max(h, w > h ? short : long),
    d = Math.min(devicePixelRatio, 3, Math.sqrt(4200000 / (sw * sh)))
  const size = Math.floor(sw * d) + 'x' + Math.floor(sh * d)
  if (c.lmlSize !== size) {
    if (c.lmlWanted !== size) {
      c.lmlWanted = size
      c.lmlWantedAt = ms
    }
    if (!c.lmlSize || ms - c.lmlWantedAt > 180) {
      c.width = Math.floor(sw * d)
      c.height = Math.floor(sh * d)
      c.lmlSize = size
    }
  }
  const hero = c.closest('.hero'),
    frame = hero ? null : songFrame(c, w, h, dt)
  if (!hero && stageStill) {
    // One still drawing, or nothing over a picture of one's own; drawn again only when it moves.
    const pictured = stage.classList.contains('pictured'),
      key = [c.width, c.height, w, h, pattern, twist, pictured, ...Object.values(frame).map((n) => n.toFixed(2))].join()
    if (c.lmlStill === key) return
    c.lmlStill = key
    g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0)
    g.clearRect(0, 0, w, h)
    if (pictured) return
    g.translate(frame.x, frame.y)
    g.scale(frame.stretch, 1)
    lightOrbits(g, pattern, 0, twist, new Float32Array(levels.length), frame.size, 264)
    return
  }
  c.lmlStill = ''
  g.setTransform(c.width / w, 0, 0, c.height / h, 0, 0)
  g.clearRect(0, 0, w, h)
  if (hero) drawLibraryWave(g, w, h, dt, ms)
  else drawImmersion(g, w, h, false, ms, frame)
}
// Start drawing at full rate right away when the stage changes layout (immersion on or off).
function easeMotion() {
  easing = true
  motion()
}
function focusMotion(on) {
  foreground = on
  motion()
}
document.addEventListener('visibilitychange', motion)
document.querySelector('main').addEventListener('scroll', motion, { passive: true })
window.addEventListener('resize', motion)
