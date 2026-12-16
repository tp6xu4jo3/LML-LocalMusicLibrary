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
  lastSample = 0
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
function clearMotion() {
  resetDrums()
  smooth.fill(0)
  levels.fill(0)
  fft.fill(0)
  bass = mid = lastSample = 0
}
function motion() {
  const canvas =
    foreground && !document.hidden && !document.querySelector('dialog').open
      ? document.querySelector('#stage:not([hidden]) canvas') || document.querySelector('.hero canvas')
      : null
  const shown =
    canvas && canvas.getBoundingClientRect().bottom > document.querySelector('header').offsetHeight
  visibleCanvas = shown ? canvas : null
  const active = !!visibleCanvas && !audio.paused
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
  for (const k in target) frame[k] += (target[k] - frame[k]) * (1 - Math.exp(-dt/105))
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
  if (ms - lastFrame < (audio.paused ? 42 : 22)) return
  const dt = Math.min(80, ms - lastFrame)
  lastFrame = ms
  spectrum(dt, ms)
  phase += dt * (0.00048 + bass * 0.0006 + mid * 0.00095 + pulse * 0.0012)
  const c = visibleCanvas,
    w = c.clientWidth,
    h = c.clientHeight,
    g = c.getContext('2d'),
    d = Math.min(devicePixelRatio, 3, Math.sqrt(4200000 / (w * h)))
  if (!w || !h) return
  if (c.width !== Math.floor(w * d) || c.height !== Math.floor(h * d)) {
    c.width = w * d
    c.height = h * d
  }
  g.setTransform(d, 0, 0, d, 0, 0)
  g.clearRect(0, 0, w, h)
  if (c.closest('.hero')) drawLibraryWave(g, w, h, dt, ms)
  else drawImmersion(g, w, h, false, ms, songFrame(c,w,h,dt))
}
function focusMotion(on) {
  foreground = on
  motion()
}
document.addEventListener('visibilitychange', motion)
document.querySelector('main').addEventListener('scroll', motion, { passive: true })
window.addEventListener('resize', motion)
