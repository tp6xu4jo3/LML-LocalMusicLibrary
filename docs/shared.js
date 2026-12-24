'use strict'
const paths = {
  pin: 'M12 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 1 1 0-9M12 12.5V21',
  stopwatch: 'M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14M9 3h6M12 3v4M12 10v4l3 2',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  lyrics: 'M3 5h18M3 12h10M3 19h10M19 18v-7l3 2M19 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  pencil: 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4',
  phone: 'M3 10a9 9 0 0 1 15-5l3 3m0-6v6h-6M21 14a9 9 0 0 1-15 5l-3-3m0 6v-6h6',
  check: 'M5.5 12.5l4.25 4.25L18.5 8',
  more: 'M5 12h.3M12 12h.3M19 12h.3',
  play: 'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z',
  pause: 'M5 4h5v16H5zM14 4h5v16h-5z',
  prev: 'M4 4h3v16H4zM20 4L7 12l13 8z',
  next: 'M17 4h3v16h-3zM4 4l13 8-13 8z',
  sound: 'M11 4L5 9H2v6h3l6 5zM15 8q4 4 0 8M18 5q7 7 0 14',
  mute: 'M11 4L5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  min: 'M4 12h16',
  max: 'M5 5h14v14H5z',
  x: 'M5 5l14 14M5 19L19 5',
  plus: 'M12 4v16M4 12h16',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  folder: 'M3 6.5V19h18V8.5h-9l-2-2z',
  collapse: 'M5 9l7 7 7-7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  queue: 'M3 5h18M3 12h10M3 19h10M17 11l5 4-5 4z',
  expand: 'M4 9V4h5M15 4h5v5m0 6v5h-5M4 15v5h5',
  shuffle: 'M3.5 6.9h2.55c5.1 0 5.95 10.2 11.05 10.2h3.4m-3.4-3.4 3.4 3.4-3.4 3.4M3.5 17.1h2.55q1.7 0 3.4-2.55m4.25-5.1q1.7-2.55 3.4-2.55h3.4m-3.4-3.4 3.4 3.4-3.4 3.4',
  repeat: 'M4 12V9q0-3 3-3h13l-3-3m3 3-3 3M20 12v3q0 3-3 3H4l3-3m-3 3 3 3',
  refresh: 'M21 11a9 9 0 1 0-2 7M21 4v7h-7',
  right: 'M9 5l7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  edit: 'M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4',
  heart: 'M12 21L3 12C-2 4 8 0 12 7 16 0 26 4 21 12Z',
}

function icon(k) {
  return (
    '<svg viewBox="0 0 24 24" fill="' +
    (['play', 'pause', 'prev', 'next'].includes(k) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="' +
    (['play', 'pause', 'prev', 'next'].includes(k) ? 0 : 1.8) +
    '" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[k] +
    '"/></svg>'
  )
}

const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;').replaceAll('>', '&gt;')

const time = (s) => Math.floor((s || 0) / 60) + ':' + String(Math.floor((s || 0) % 60)).padStart(2, '0')
// The badge left of a song's length, from the quality each platform measures ("lossless/44100",
// "lossy/160"). Lossy audio shows its tier, rounded down with a little slack so 158k reads 160k;
// lossless shows CD, or Hi-Res from 88.2kHz up.
const qualityTiers = [96, 128, 160, 192, 256, 320]
function qualityBadge(q) {
  const m = /^(lossless|lossy)\/(\d+)$/.exec(q || '')
  if (!m) return ''
  const n = +m[2]
  if (m[1] === 'lossless')
    return n >= 88200
      ? '<span class="quality hires" title="無損 · ' + n / 1000 + ' kHz">Hi-Res</span>'
      : '<span class="quality cd" title="無損 · ' + n / 1000 + ' kHz">CD</span>'
  const tier = qualityTiers.filter((t) => n * 1.05 >= t).pop() || Math.max(8, Math.round(n / 8) * 8)
  return '<span class="quality" title="有損 · 平均約 ' + n + ' kbps">' + tier + 'k</span>'
}
const btn = (a, k, t = '', c = '', v = '') =>
  '<button class="' + c + '" title="' + t + '" data-a="' + a + '" data-v="' + v + '">' + icon(k) + '</button>'
const artCache = []
const palettes = [
  ['#211331', '#fc567b', '#ffa6a5'],
  ['#0a1634', '#4769ff', '#8beffe'],
  ['#291318', '#fe853f', '#ffe79e'],
  ['#201238', '#974ef7', '#ffb6eb'],
  ['#032b31', '#10bb90', '#d7ff8a'],
  ['#131521', '#a5aec6', '#fff'],
]
const tau = Math.PI * 2
const bandEdges = [30, 72, 115, 180, 285, 450, 710, 1120, 1780, 2820, 4480, 7100, 15000]
const levels = new Float32Array(bandEdges.length - 1)
function strandPower(energy, u) {
  const at = u * energy.length,
    i = Math.floor(at),
    f = at - i
  return 1.3 * (energy[i] + (energy[(i + 1) % energy.length] - energy[i]) * f * f * (3 - 2 * f))
}
// Sweep long ellipses across the centre, using the same geometry for covers and playback.
function lightOrbits(g, n, time, seed, energy, scale, count, tilt = 0) {
  const colors = palettes[n],
    drift = time * 0.38 + seed
  const turn = n * 1.7 - 0.6 + 0.27 * Math.sin(drift) + tilt
  const sweep = 0.38 * Math.sin(time * 0.53 + seed)
  g.save()
  g.rotate(turn)
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, scale * 1.45)
  glow.addColorStop(0, colors[1])
  glow.addColorStop(1, 'transparent')
  g.fillStyle = glow
  g.globalAlpha = 0.17
  g.fillRect(-scale * 1.5, -scale * 1.5, scale * 3, scale * 3)
  g.globalCompositeOperation = 'lighter'
  for (let j = 0; j < count; j++) {
    const u = j / count,
      a = u * tau
    const power = strandPower(energy, u)
    const depth = Math.sin(a + drift)
    const x = (0.425 + 0.105 * power) * Math.sin(a + sweep)
    const y = (0.325 + 0.13 * power) * Math.cos(a * ((n % 3) + 1) - sweep)
    const major = 0.725 + 0.112 * power
    const minor = 0.2 + 0.125 * Math.cos(a + sweep) + power * (0.075 + 0.045 * Math.sin(a * 3 + time * 4))
    g.beginPath()
    g.ellipse(x * scale, y * scale, major * scale, minor * scale, a / 2 + 0.12 * Math.sin(a + drift), 0, tau)
    g.strokeStyle = colors[j % 4 === 0 ? 2 : 1]
    g.globalAlpha = (0.105 + 0.145 * depth * depth + 0.042 * power) * (j % 4 === 0 ? 1.14 : 1)
    g.lineWidth = (count < 180 ? 0.94 : 1.35) * (1 + 0.18 * depth)
    g.stroke()
  }
  g.restore()
}
function design(n, exportImage = false) {
  if (!exportImage && artCache[n]) return artCache[n]
  const c = document.createElement('canvas'),
    g = c.getContext('2d')
  c.width = c.height = exportImage ? 1200 : 400
  if (exportImage) g.scale(3, 3)
  const colors = palettes[n % 6]
  g.fillStyle = colors[0]
  g.fillRect(0, 0, 400, 400)
  g.translate(200, 200)
  const pose = new Float32Array(levels.length)
  lightOrbits(g, n, 0, 0, pose, 169, 220)
  if (exportImage) return c.toDataURL('image/jpeg', 0.96)
  return (artCache[n] = c.toDataURL())
}

let visualKey = '',
  pattern = 0,
  twist = 0
function setPattern(key) {
  if (key === visualKey) return
  let hash = 2166136261
  for (const ch of key) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0
  const next = hash % palettes.length
  pattern = visualKey && pattern === next ? (next + 1 + ((hash >>> 8) % 5)) % palettes.length : next
  visualKey = key
  twist = ((hash >>> 16) / 65536) * Math.PI
  document.body.style.setProperty('--glow', palettes[pattern][0])
}

let lastFrame = 0,
  bass = 0,
  mid = 0,
  pulse = 0,
  phase = 0,
  px = 0.7,
  py = 0.5
let lastBeat = -Infinity
// The unsmoothed analyser is independent of the 12 line envelopes.
// Only a low-frequency attack can move the whole shape.
const drum = { frame: -Infinity, start: 0, strike: -Infinity, baseline: 0, variation: 0, previous: 0 }
// What is left of a beat when the music stops: it eases back instead of vanishing.
const settle = { size: 0, at: -Infinity }
const settling = (ms) => ms - settle.at < 320
function resetDrums() {
  const ms = performance.now()
  settle.size = beatZoom(ms) - 1
  settle.at = ms
  drum.frame = drum.strike = lastBeat = -Infinity
  drum.baseline = drum.variation = drum.previous = pulse = 0
}

function detectDrums(ms) {
  const dt = ms - drum.frame
  if (dt < 14) return
  const { sensor, bins } = drum
  sensor.getFloatFrequencyData(bins)
  const hz = ctx.sampleRate / sensor.fftSize
  let deep = 0,
    upper = 0,
    body = 0
  // Sum linear power rather than changes of individual dB bins: a moving
  // bass note can redistribute energy without being a new drum attack.
  for (let k = Math.ceil(35 / hz); k * hz < 420; k++) {
    const power = 10 ** (bins[k] / 10)
    if (k * hz < 120) deep += power
    else if (k * hz < 180) upper += power
    else body += power
  }
  const low = Math.sqrt(deep + 0.72 * upper)
  if (dt > 160) {
    resetDrums()
    drum.start = ms
    drum.baseline = drum.previous = low
  } else if (ms - drum.start < 150) {
    // Establish a reference after starting, seeking or resuming.
    drum.baseline = Math.max(low, drum.baseline)
  } else {
    const floor = Math.max(0.001, drum.baseline)
    const rise = (low - drum.previous) / floor
    const lift = (low - drum.baseline) / floor
    // A sharp onset can still stand out over an already loud bass line.
    const transient = Math.min(0.08, Math.max(0, rise - 0.28) * 0.45)
    const gate = 0.19 + Math.min(0.55, drum.variation * 0.85) - transient
    // Allow the kick's initial attack to settle into its lower fundamental.
    if (rise > 0.115 && lift > gate && low > 0.0025) drum.strike = ms
    if (
      ms - lastBeat >= 290 &&
      ms - drum.strike < 52 &&
      lift > 0.13 &&
      low > 0.0025 &&
      deep > 0.6 * body &&
      deep > 0.25 * upper
    ) {
      lastBeat = ms
      pulse = Math.min(1, 0.67 + 0.18 * Math.max(0, lift - gate) + 0.12 * Math.max(0, rise))
    }
    const change = Math.min(1, Math.abs(rise))
    drum.variation += (change - drum.variation) * (1 - Math.exp(-dt / 650))
    drum.baseline += (low - drum.baseline) * (1 - Math.exp(-dt / 145))
  }
  drum.previous = low
  drum.frame = ms
  if (ms !== lastBeat) pulse *= Math.exp(-dt / 215)
}
function spectrum(dt, ms) {
  const live = analyser && !audio.paused && !audio.seeking && audio.readyState >= 2
  if (live) analyser.getByteFrequencyData(fft)
  const band = (low, high, peakWeight = 0) => {
    if (!live) return 0
    const bins = analyser.fftSize / ctx.sampleRate
    const start = Math.ceil(low * bins),
      end = Math.min(fft.length, Math.ceil(high * bins))
    let sum = 0,
      peak = 0
    for (let i = start; i < end; i++) {
      sum += fft[i] * fft[i]
      peak = Math.max(peak, fft[i])
    }
    const rms = Math.sqrt(sum / Math.max(1, end - start))
    return (rms + (peak - rms) * peakWeight) / 255
  }
  const follow = (v, target, rise, fall) =>
    v + (target - v) * (1 - Math.exp(-dt / (target > v ? rise : fall)))
  // Separate envelopes keep a bass transient from lifting the treble rings.
  for (let i = 0; i < levels.length; i++) {
    const strength = band(bandEdges[i], bandEdges[i + 1], 0.14 + i * 0.033)
    const target = Math.min(1, Math.max(0, (strength - 0.17) * (1.23 + i * 0.043))) ** 1.65
    levels[i] = follow(levels[i], target, 32, 185 - i * 5)
  }
  const low = band(35, 180),
    body = band(180, 750),
    presence = band(750, 3200)
  bass = follow(bass, low, 55, 245)
  mid = follow(mid, (body + presence) * 0.5, 75, 240)
}
// Quick expansion and a smooth return without a second bounce.
function beatZoom(ms) {
  const age = ms - lastBeat,
    rest = settling(ms) ? settle.size * (1 - Math.max(0, ms - settle.at) / 320) ** 3 : 0
  if (age < 0 || age > 450 || !pulse) return 1 + rest
  return 1 + Math.max(rest, 0.137 * pulse * (1 - Math.exp(-age / 17)) * Math.exp(-age / 410) * (1 - (age / 450) ** 2))
}
function drawImmersion(g, w, h, compact, ms, frame) {
  g.save()
  const immersive = g.canvas.closest('.immersed,.verseFull')
  if (frame) {
    g.translate(frame.x, frame.y)
    g.scale(frame.stretch, 1)
  } else if (immersive) {
    g.translate(w / 2, h / 2)
    if (w > h) g.scale(Math.min(1.55, w / h), 1)
  } else g.translate(w * (0.5 + 0.046 * (px - 0.5)), h * ((compact ? 0.5 : 0.48) + 0.04 * (py - 0.5)))
  const size = frame ? frame.size : compact ? w * 0.355 : immersive ? Math.min(w * 0.77, h * 0.46) : Math.min(w * 0.49, h * 0.85)
  const zoom = beatZoom(ms)
  g.scale(zoom, zoom)
  lightOrbits(g, pattern, phase * 0.64, twist, levels, size, compact ? 156 : 264, (px - 0.5) * 0.32)
  g.restore()
}

const waveColors = [
  palettes[1][2],
  palettes[1][1],
  palettes[3][1],
  palettes[0][1],
  palettes[2][1],
  palettes[2][2],
  palettes[4][2],
  palettes[4][1],
  palettes[1][2],
]
let chroma = 0
function drawLibraryWave(g, w, h, dt, ms) {
  const controls = g.canvas.parentElement.querySelector('.actions')
  const edge = controls.offsetLeft + controls.offsetWidth
  const start = Math.max(0, edge - w * 0.17)
  const span = w - start
  chroma = (chroma + dt * (0.000021 + mid * 0.000008)) % 1
  const cycle = span * 1.18
  const left = start - cycle * ((chroma + 0.9) % 1)
  const gradient = g.createLinearGradient(left, 0, left + cycle * 2, 0)
  const steps = waveColors.length - 1
  for (let i = 0; i <= steps * 2; i++) gradient.addColorStop(i / (steps * 2), waveColors[i % steps])
  const t = phase * 0.64
  // Sample the shared curves once per column. Varying phase along each strand
  // produces the crossing filaments without drawing any closed paths.
  const cols = Math.ceil(span / 5),
    curves = []
  for (let i = 0; i <= cols; i++) {
    const u = i / cols,
      x = start + u * span,
      z = 10.4 * u - px * 0.9
    const pointer = 0.18 * (py - 0.5) * Math.exp(-((x / w - px) ** 2) * 35)
    const crest = 0.175 * Math.sin(z - t)
    const fold = 0.125 * Math.sin(z * 1.42 + t * 0.63)
    curves.push([
      x,
      0.5 + pointer,
      crest,
      fold,
      Math.cos(z - t),
      Math.sin(z * 0.72 + t * 0.85),
      Math.cos(z * 1.42 + t * 0.63),
    ])
  }
  g.save()
  const zoom = beatZoom(ms),
    center = (edge + w) / 2
  g.translate(center, h / 2)
  g.scale(zoom, zoom)
  g.translate(-center, -h / 2)
  g.globalCompositeOperation = 'lighter'
  for (let layer = 0; layer < 2; layer++) {
    const count = layer ? 32 : 46
    for (let j = 0; j < count; j++) {
      const u = j / (count - 1),
        light = j % 9 === 0
      const theta = u * tau + layer * 0.86 + t * 0.22,
        twist = Math.sin(theta),
        arc = Math.cos(theta)
      const power = strandPower(levels, j / count)
      const spread = 0.154 * twist
      const lift = 1 + 0.25 * power
      const ripple = power * (0.035 + 0.02 * Math.sin((j / count) * tau * 3 + t * 4))
      g.beginPath()
      for (const [x, base, crest, fold, a, b, c] of curves) {
        const wave = layer
          ? -0.61 * crest + fold * arc + 0.11 * twist * c + 0.13 * arc * b
          : crest * (0.85 + 0.33 * arc) + spread * a + fold * 0.68 + 0.105 * arc * b
        const y = base + lift * wave + ripple * (arc * b + twist * c)
        g.lineTo(x, h * y)
      }
      g.strokeStyle = light ? palettes[5][1] : gradient
      g.lineWidth = light ? 0.88 : 0.76
      g.globalAlpha = (layer ? 0.19 : 0.3) * (0.85 + 0.38 * arc) * (light ? 0.72 : 1) * (1 + 0.22 * power)
      g.stroke()
    }
  }
  g.restore()
  // Keep the controls' fade fixed while the wave pulses underneath.
  g.save()
  const fade = g.createLinearGradient(start, 0, edge + span * 0.18, 0)
  fade.addColorStop(0, 'transparent')
  fade.addColorStop((edge - start) / (edge + span * 0.18 - start), '#ffffff18')
  fade.addColorStop(1, 'white')
  g.globalCompositeOperation = 'destination-in'
  g.globalAlpha = 1
  g.fillStyle = fade
  g.fillRect(0, 0, w, h)
  g.restore()
}

// Shared product rules for home pinning and collection search. Pins are device-local preferences.
const homePins = (() => {
  const key = 'lml.homePins.v1'
  let stored
  try { stored = JSON.parse(localStorage.getItem(key)) || {} } catch { stored = {} }
  let active = '', draft = []
  const get = kind => Array.isArray(stored[kind]) ? stored[kind].slice(0, 3) : []
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(stored)) } catch {} }
  return {
    active: () => active,
    start(kind) { active = active === kind ? '' : kind; draft = active ? get(kind) : [] },
    cancel() { active = ''; draft = [] },
    toggle(id) {
      if (draft.includes(id)) draft = draft.filter(x => x !== id)
      else if (draft.length < 3) draft.push(id)
      else return false
      return true
    },
    commit() { if (active) { stored[active] = draft.slice(); persist() }; this.cancel() },
    renameArtist(old, next) {
      stored.artists = [...new Set(get('artists').map(x => x === old ? next : x))].filter(Boolean)
      persist()
    },
    // Dragging a pinned card changes only the pin order; dragging an unpinned card reorders
    // the unpinned cards while pinned ones keep their library slots.
    reorder(kind,records,ordered,moved) {
      const pins=get(kind), pinned=x=>pins.includes(x.id)
      if(pinned(moved)){
        stored[kind]=ordered.filter(pinned).map(x=>x.id)
        persist()
        return records
      }
      const rest=ordered.filter(x=>!pinned(x))
      let n=0
      return records.map(x=>pinned(x) ? x : rest[n++])
    },
    order(kind, records, id) {
      const pinned = get(kind)
      return [...records.filter(x => pinned.includes(id(x))).sort((a,b) => pinned.indexOf(id(a))-pinned.indexOf(id(b))),
        ...records.filter(x => !pinned.includes(id(x)))]
    },
    controls(kind) {
      return btn('pinMode','pin','釘選（最多三個）','round pinControl' + (active === kind ? ' chosen' : ''),kind) +
        (active === kind ? btn('pinConfirm','check','確認釘選','round pinControl',kind) : '')
    },
    mark(kind, id, html) {
      if (active !== kind) return html
      return '<div class="pinCard" data-pin-id="' + esc(id) + '">' + html +
        '<button type="button" class="pinPick' + (draft.includes(id) ? ' chosen' : '') + '" aria-pressed="' +
        draft.includes(id) + '" aria-label="選取釘選">' + icon(draft.includes(id) ? 'check' : 'pin') + '</button></div>'
    }
  }
})()
// Text that is written differently but reads the same compares equal: full/half width, case,
// spaces, hiragana/katakana, and Simplified, Traditional and Japanese forms (variants.js).
const variantMaps = (() => {
  let maps
  const unpack = s => {
    const chars = Array.from(s || ''), map = new Map()
    for (let i = 0; i + 1 < chars.length; i += 2) map.set(chars[i], chars[i + 1])
    return map
  }
  return () => maps || (maps = typeof variantPairs === 'undefined' ? { fold: new Map(), traditional: new Map() }
    : { fold: unpack(variantPairs.fold), traditional: unpack(variantPairs.traditional) })
})()
const searchKeys = new Map()
function searchKey(value) {
  const text = String(value ?? '')
  let key = searchKeys.get(text)
  if (key !== undefined) return key
  const { fold } = variantMaps()
  key = Array.from(text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ''), ch => {
    const code = ch.codePointAt(0)
    if (code >= 0x30a1 && code <= 0x30f6) ch = String.fromCodePoint(code - 0x60)
    return fold.get(ch) || ch
  }).join('')
  if (searchKeys.size > 5000) searchKeys.clear()
  searchKeys.set(text, key)
  return key
}
const matchesQuery = (q, ...fields) => {
  const wanted = searchKey(q)
  return fields.some(v => searchKey(v).includes(wanted))
}
// Simplified -> Taiwan Traditional, character by character.
const toTraditional = text => Array.from(text, ch => variantMaps().traditional.get(ch) || ch).join('')

// The hosts supply callbacks; presentation and action order are shared.
function actionMenu(items, emit) {
  const rank = name => /永久|刪除|確定移除/.test(name) ? 5 :
    /移出|移除/.test(name) ? 4 : /封面|本機選擇/.test(name) ? 3 :
    /更改|命名|編輯/.test(name) ? 2 : /跳轉/.test(name) ? 1 : 0
  const style = item => item.danger || rank(item.name)===5 ? 'choice danger' : /^編輯/.test(item.name) ? 'choice accent' : 'choice'
  const sorted = items.filter(Boolean).sort((a,b)=>rank(a.name)-rank(b.name))
  // "Go to artist" and "go to album" share one row: 藝人 ↗ on the left, 專輯 ↗ on the right.
  const jumps = sorted.filter(item=>/^跳轉到(藝人|專輯)$/.test(item.name))
  let html = ''
  for (const item of sorted) {
    if (jumps.includes(item)) {
      if (item !== jumps[0]) continue
      html += '<div class="choicePair">' + jumps.map(j=>emit({...j, name:j.name.slice(3)}, 'choice jumpTo')).join('') + '</div>'
    } else html += emit(item, style(item))
  }
  return '<div class="actionMenu">' + html + '</div>'
}
const sortableRows = '.sortTracks>.row,.sortLists>.list,.homeLists>.list,.catalog .albums>.album,.hero + .heading + .albums>.album'
function moveSortingItem(d, main) {
  const {parent,row,ghost,x,y} = d
  const bounds=main.getBoundingClientRect()
  if(y<bounds.top+45)main.scrollTop-=8
  if(y>bounds.bottom-45)main.scrollTop+=8
  ghost.style.top=y-d.offset+'px'
  if(row.classList.contains('album')){
    ghost.style.left=x-d.left+'px'
    const box=parent.getBoundingClientRect()
    if(x<box.left+32)parent.scrollLeft-=8
    if(x>box.right-32)parent.scrollLeft+=8
    const target=[...parent.children].find(el=>{
      const b=el.getBoundingClientRect()
      return x>=b.left && x<b.right && y>=b.top && y<b.bottom
    })
    if(target && target!==row)parent.insertBefore(row,row.compareDocumentPosition(target)&4 ? target.nextSibling : target)
  }else{
    const before=[...parent.children].find(el=>{
      const b=el.getBoundingClientRect()
      return el!==row && b.top+b.height/2>y
    })||null
    if(row.nextElementSibling!==before)parent.insertBefore(row,before)
  }
}
// Long-press a row of a list (the play queue) and drag it to a new place. Before the press
// selects a row, touches scroll the list as usual. done(from, to) gets the old and new positions.
function sortableList(list, scroller, done) {
  let d = null, blockUntil = 0
  const stop = new AbortController(), opt = { signal: stop.signal }
  const alive = () => list.isConnected || (stop.abort(), false)
  function start(row, x, y, pointer) {
    d = { row, parent: list, x, y, pointer, from: [...list.children].indexOf(row) }
    const mine = d
    d.timer = setTimeout(() => {
      if (d !== mine || !row.isConnected) return
      const rect = row.getBoundingClientRect()
      d.left = d.x - rect.left
      d.offset = d.y - rect.top
      d.ghost = row.cloneNode(true)
      d.ghost.classList.add('ghost')
      Object.assign(d.ghost.style, { left: rect.left + 'px', width: rect.width + 'px', top: rect.top + 'px' })
      ;(list.closest('dialog') || document.body).append(d.ghost)
      row.classList.add('grabbing')
      // Scroll whichever one scrolls: the list itself on phones, the dialog on the desktop.
      const area = list.scrollHeight > list.clientHeight + 1 ? list : scroller
      const frame = () => { if (d === mine && d.ghost) { moveSortingItem(d, area); requestAnimationFrame(frame) } }
      frame()
    }, 330)
  }
  function finish(cancel) {
    const mine = d
    if (!mine) return
    d = null
    clearTimeout(mine.timer)
    if (!mine.ghost) return
    mine.ghost.remove()
    mine.row.classList.remove('grabbing')
    blockUntil = performance.now() + 350
    const to = [...list.children].indexOf(mine.row)
    if (!cancel && to >= 0 && to !== mine.from) done(mine.from, to)
  }
  const rowAt = target => {
    const row = target.closest('.row')
    return row && row.parentElement === list && !target.closest('.dots,.artistLink,.sub') ? row : null
  }
  list.addEventListener('click', e => { if (performance.now() < blockUntil) { e.preventDefault(); e.stopPropagation() } }, { capture: true, signal: stop.signal })
  list.addEventListener('pointerdown', e => {
    const row = e.pointerType === 'mouse' && e.button === 0 && rowAt(e.target)
    if (row) start(row, e.clientX, e.clientY, e.pointerId)
  }, opt)
  window.addEventListener('pointermove', e => {
    if (!alive() || !d || d.pointer !== e.pointerId) return
    if (d.ghost) { d.x = e.clientX; d.y = e.clientY }
    else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) finish(true)
  }, opt)
  window.addEventListener('pointerup', e => { if (alive() && d?.pointer === e.pointerId) finish(false) }, opt)
  window.addEventListener('pointercancel', e => { if (alive() && d?.pointer === e.pointerId) finish(true) }, opt)
  list.addEventListener('touchstart', e => {
    finish(true)
    const row = e.touches.length === 1 && rowAt(e.target)
    if (row) start(row, e.touches[0].clientX, e.touches[0].clientY, 'touch')
  }, { passive: true, signal: stop.signal })
  list.addEventListener('touchmove', e => {
    if (!d || d.pointer !== 'touch') return
    const t = e.touches[0]
    if (!d.ghost) { if (Math.hypot(t.clientX - d.x, t.clientY - d.y) > 8) finish(true); return }
    if (e.cancelable) e.preventDefault()
    d.x = t.clientX
    d.y = t.clientY
  }, { passive: false, signal: stop.signal })
  list.addEventListener('touchend', () => { if (d?.pointer === 'touch') finish(false) }, opt)
  list.addEventListener('touchcancel', () => { if (d?.pointer === 'touch') finish(true) }, opt)
}
function orderedCards(d, records, kind, resolve){
  const ordered=[...d.parent.children].map(el=>resolve(el.dataset.v))
  if(ordered.length!==records.length || new Set(ordered).size!==records.length || ordered.some(x=>!x))return records
  return homePins.reorder(kind,records,ordered,resolve(d.row.dataset.v))
}

let searchCategory = 'songs'
function searchResults(groups) {
  const visible = groups.filter(([, , records]) => records.length)
  if (!visible.some(([id]) => id === searchCategory)) searchCategory = visible[0]?.[0] || 'songs'
  const tabs = visible.map(([id, label]) =>
    '<button data-a="searchTab" data-v="' + id + '" aria-pressed="' +
    (id === searchCategory) + '">' + label + '</button>').join('')
  return {
    tabs: '<div class="searchTabs">' + tabs + '</div>',
    body: visible.find(([id]) => id === searchCategory)?.[3]() || '<p class="empty">沒有符合的項目</p>',
  }
}

function chooseCover(done) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    try {
      const bmp = await createImageBitmap(file)
      const canvas = document.createElement('canvas'),
        side = Math.min(bmp.width, bmp.height)
      canvas.width = canvas.height = Math.min(1200, side)
      canvas
        .getContext('2d')
        .drawImage(
          bmp,
          (bmp.width - side) / 2,
          (bmp.height - side) / 2,
          side,
          side,
          0,
          0,
          canvas.width,
          canvas.height,
        )
      bmp.close()
      done(canvas.toDataURL('image/jpeg', 0.92))
    } catch {
      toast('無法開啟圖片')
    }
  }
  input.click()
}

// LML's own note icon for the YouTube Music tab, not Google's logo.
const musicIcon =
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#f2f4f7"/>' +
  '<path d="M10 16V8.2l6-1.5v7.8" fill="none" stroke="#14161b" stroke-width="1.7" stroke-linejoin="round"/>' +
  '<ellipse cx="8.2" cy="16.1" rx="2.3" ry="1.9" fill="#14161b"/><ellipse cx="14.2" cy="14.6" rx="2.3" ry="1.9" fill="#14161b"/></svg>'
// Shown in the tab's place until the site has something to show (body.musicReady).
function placeMusicWait(name = 'YouTube Music') {
  let wait = $('#musicWait')
  if (!wait) {
    wait = document.createElement('div')
    wait.id = 'musicWait'
    wait.innerHTML = '<div role="status"><span class="spinner"></span><span class="siteName"></span></div>'
    document.body.append(wait)
    // Lay it out off screen first, so it slides in the first time too.
    wait.offsetWidth
  }
  wait.querySelector('.siteName').textContent = '正在進入 ' + name
  wait.style.top = $('header').getBoundingClientRect().height + 'px'
}
function musicReady(on) {
  document.body.classList.toggle('musicReady', on)
}

// head: what to show above the actions.
function actionPopup(anchor, items, head = '') {
  document.querySelector('.actionPopup')?.remove()
  const pop = document.createElement('section')
  pop.className = 'actionPopup'
  pop.innerHTML = head + actionMenu(items.map(([name,run,danger],i)=>({name,run,danger,i})),
    ({name,i},style)=>'<button class="'+style+'" data-index="'+i+'">'+esc(name)+'</button>')
  const host = (anchor.at ? anchor.from : anchor).closest('dialog') || document.body
  host.append(pop)
  // From a button the menu hangs under it; from a right click (anchor.at) it opens at the pointer.
  const rect = anchor.at ? null : anchor.getBoundingClientRect()
  const left = Math.max(8,Math.min(innerWidth-pop.offsetWidth-8,rect ? rect.right-pop.offsetWidth : anchor.at.x))
  const top = rect ? (rect.bottom+6+pop.offsetHeight < innerHeight ? rect.bottom+6 : rect.top-6-pop.offsetHeight)
    : Math.min(anchor.at.y, innerHeight-pop.offsetHeight-8)
  pop.style.left = left+'px'
  pop.style.top = Math.max(8,top)+'px'
  const controller = new AbortController()
  function dismiss() { controller.abort(); pop.remove() }
  const opt = {capture:true,signal:controller.signal}
  document.addEventListener('pointerdown', e=>{if(!pop.contains(e.target))dismiss()}, opt)
  document.addEventListener('scroll', e=>{if(!pop.contains(e.target))dismiss()}, opt)
  window.addEventListener('resize',dismiss,opt)
  pop.onclick = e=>{
    e.stopPropagation()
    const item = e.target.closest('button')
    if(!item)return
    dismiss()
    items[item.dataset.index][1]()
  }
}

function moveCredits(data, rows, artist, album) {
  const ids = new Set(rows.map(t=>t.id))
  const previous = new Set(rows.map(t=>t.artist))
  if (artist) for(const t of rows)t.artist=artist
  const byId = new Map(data.tracks.map(t=>[t.id,t]))
  const target = album && data.albums.find(a=>a.title===album)
  const removed = new Set()
  for(const a of data.albums){
    if(!a.entries.some(e=>ids.has(e.trackId))) continue
    if(album!==undefined && a!==target){
      a.entries=a.entries.filter(e=>!ids.has(e.trackId))
      a.entries.forEach((e,i)=>e.number=i+1)
      if(!a.entries.length)removed.add(a.id)
    }
    const credits=a.entries.map(e=>byId.get(e.trackId)?.artist)
    if(previous.has(a.artist) && !credits.includes(a.artist)) a.artist=credits.find(Boolean)||''
  }
  if(album!==undefined){
    data.albums=data.albums.filter(a=>!removed.has(a.id))
    for(const p of data.playlists)if(removed.has(p.coverAlbum))p.coverAlbum=null
    data.singles=data.singles.filter(id=>!ids.has(id))
    if(album){
      const dest=target || {id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),title:album,artist:rows[0].artist,year:0,entries:[]}
      if(!target)data.albums.push(dest)
      const existing=new Set(dest.entries.map(e=>e.trackId))
      for(const id of ids)if(!existing.has(id))dest.entries.push({trackId:id,number:dest.entries.length+1})
    }else data.singles.push(...ids)
  }
  for(const name of previous){
    if(data.tracks.some(t=>t.artist===name)) continue
    for(const a of data.albums)if(a.artist===name)a.artist=byId.get(a.entries[0]?.trackId)?.artist||''
    delete data.artistCovers[name]
  }
}

function editMetadata(type, ids, preview) {
  const mobile = typeof LML !== 'undefined'
  const source = mobile ? db : catalogData
  const id = ids[0], song = type==='tracks', artist = type==='artist'
  const label = song?'歌曲':artist?'藝人':'專輯'
  if(song && ids.length>1)return editTrackTree(ids)
  const lookup=new Map(source.tracks.map(t=>[t.id,t]))
  const rows = song?ids.map(k=>lookup.get(k)):[artist?{title:id}:source.albums.find(a=>a.id===id)]
  const single=rows.length===1
  const common=key=>rows.every(t=>t[key]===rows[0][key])?rows[0][key]:''
  const albumsForSong=song?source.albums.filter(a=>a.entries.some(e=>e.trackId===id)):[]
  const album=single && albumsForSong.length===1?albumsForSong[0].title:''
  const field=(name,key,value,hint='')=>'<label>'+name+'<input class="'+key+'" maxlength="160" value="'+esc(value||'')+'" placeholder="'+esc(hint)+'"></label>'
  const fields=rows.map(t=>field(label+'名稱','metaTitle',t.title||t.name)).join('')
  const picks=single?Array.from({length:6},(_,i)=>'<button aria-label="原創封面 '+(i+1)+'"><img src="'+design(i)+'"></button>').join(''):''
  const body='<section class="coverEditor'+(artist?' artist':'')+'">'+(single?'<img class="coverPreview" src="'+esc(preview)+'">':'')+
    '<div class="batchFields">'+fields+'</div>'+
    (song?field('藝人','metaArtist',common('artist'),'留空保留原藝人')+
    field('專輯','metaAlbum',album,!single||albumsForSong.length>1?'保留原專輯，輸入名稱即可移動':'留空設為單曲'):'')+
    (single?'<small>原創封面</small><div class="coverGrid">'+picks+'</div>':'')+
    '<p role="alert"></p><div class="editorActions">'+(single?'<button class="localImage">'+icon('download')+(artist?'上傳藝人圖片':'上傳'+label+'封面')+'</button>':'')+
    '<button class="pill">儲存</button></div></section>'
  if(mobile)show('編輯'+label,body)
  else dialog('編輯'+label,body)
  const pane=modal.querySelector('.coverEditor')
  let jpeg=''
  if(single){
    const buttons=pane.querySelectorAll('.coverGrid button')
    function setImage(url,index){
      pane.querySelector('img').src=url
      jpeg=url.split(',')[1]
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
    }
    buttons.forEach((b,i)=>b.onclick=()=>setImage(design(i,true),i))
    pane.querySelector('.localImage').onclick=()=>chooseCover(setImage)
  }
  pane.querySelector('.pill').onclick=()=>{
    const error=s=>pane.querySelector('[role=alert]').textContent=s
    const titles=Array.from(pane.querySelectorAll('.metaTitle'),el=>el.value.trim())
    if(titles.some(t=>!t))return error('請填寫名稱')
    if(source!==(mobile?db:catalogData))return error('曲庫已變更，請重新開啟編輯')
    const next=structuredClone(source)
    const name=titles[0]
    if(song){
      const index=new Map(next.tracks.map(t=>[t.id,t]))
      const tracks=ids.map((k,i)=>{
        const t=index.get(k)
        if(titles[i] !== (t.title||t.name))t.name=t.title=titles[i]
        return t
      })
      const dest=pane.querySelector('.metaAlbum').value.trim()
      const credit=pane.querySelector('.metaArtist').value.trim()
      if(dest!==album || (credit && credit!==common('artist')))moveCredits(next,tracks,credit,dest===album?undefined:dest)
    }else if(name!==rows[0].title){
      const records=[...next.tracks,...next.albums]
      if(!artist && next.albums.some(a=>a.title===name))
        return error('已有同名'+label+'，請編輯歌曲來移動歸屬')
      if(artist){
        // A name that already exists merges the two artists; that cannot be undone, so ask once.
        const owned=records.filter(t=>t.artist===name)
        if(owned.length && pane.dataset.merge!==name){
          pane.dataset.merge=name
          pane.querySelector('.pill').textContent='確認合併'
          return error('已有藝人「'+name+'」。「'+id+'」的 '+next.tracks.filter(t=>t.artist===id).length+' 首歌和 '+
            next.albums.filter(a=>a.artist===id).length+' 張專輯將併入「'+name+'」，合併後無法復原。')
        }
        for(const t of records)if(t.artist===id)t.artist=name
        if(next.artistCovers[id] && !next.artistCovers[name])next.artistCovers[name]=next.artistCovers[id]
        delete next.artistCovers[id]
      }else next.albums.find(a=>a.id===id).title=name
    }
    modal.close()
    commitMetadata(source,next,{type,id,key:artist?name:id,jpeg})
  }
  if(artist)pane.querySelector('.metaTitle').oninput=()=>{
    delete pane.dataset.merge
    pane.querySelector('.pill').textContent='儲存'
    pane.querySelector('[role=alert]').textContent=''
  }
}
function commitMetadata(source,next,{type,id,key,jpeg='',quiet=false}){
  const mobile = typeof LML !== 'undefined'
  if(mobile){
    if(type==='artist' && key!==id){
      homePins.renameArtist(id,key)
      if(subject===id)subject=key
      if(returnArtist===id)returnArtist=key
    }
    const {tracks,albums,singles,artistCovers,playlists}=next
    send('save',{tracks,albums,singles,artistCovers,playlists, ...(jpeg?{preset:{type,id:key,jpeg}}:{})})
  }else{
    next.tracks=next.tracks.filter((t,i)=>t.artist!==source.tracks[i].artist||t.title!==source.tracks[i].title)
      .map(({id,title,artist})=>({id,title,artist}))
    delete next.playlists
    send('metadata',{value:JSON.stringify(next),type,id,key,jpeg,...(quiet?{quiet:true}:{})})
  }
}
// Several songs: artist -> singles / albums -> songs, every level foldable. Renaming moves only
// the selected songs; a name that already exists merges, after a summary the user confirms.
function editTrackTree(ids){
  const mobile = typeof LML !== 'undefined'
  const source = mobile ? db : catalogData
  const lookup = new Map(source.tracks.map(t=>[t.id,t]))
  const picked = ids.map(k=>lookup.get(k)).filter(Boolean)
  const chosen = new Set(picked.map(t=>t.id))
  const byArtist = new Map()
  for(const t of picked){
    if(!byArtist.has(t.artist))byArtist.set(t.artist,{singles:[],albums:new Map()})
    const node=byArtist.get(t.artist)
    const holders=source.albums.filter(a=>a.entries.some(e=>e.trackId===t.id))
    if(!holders.length)node.singles.push(t)
    for(const a of holders){
      if(!node.albums.has(a.id))node.albums.set(a.id,[])
      node.albums.get(a.id).push(t)
    }
  }
  const fold = (open) => '<button type="button" class="fold" aria-expanded="'+open+'" aria-label="展開或收合">'+icon('collapse')+'</button>'
  const song = t => '<div class="leaf"><input class="songTitle" data-id="'+esc(t.id)+'" maxlength="160" value="'+esc(t.title||t.name||'')+'" aria-label="歌名"></div>'
  const many = picked.length > 20
  let n = 0
  const tree = [...byArtist].map(([name,node])=>{
    const open = !many || n++ === 0
    const groups = (node.singles.length ? '<div class="node albumNode" data-album=""><div class="nodeHead">'+fold(true)+'<span class="label">單曲</span><small>'+node.singles.length+' 首</small></div><div class="nodeBody">'+node.singles.map(song).join('')+'</div></div>' : '') +
      [...node.albums].map(([aid,list])=>{
        const a=source.albums.find(x=>x.id===aid), others=a.entries.filter(e=>!chosen.has(e.trackId)).length
        return '<div class="node albumNode" data-album="'+esc(aid)+'"><div class="nodeHead">'+fold(true)+'<input class="albumName" maxlength="160" value="'+esc(a.title)+'" placeholder="留空設為單曲" aria-label="專輯名稱"><small title="'+(others?'這張專輯另有 '+others+' 首未選取，會留在原專輯':'')+'">'+(others?'已選 '+list.length+'/'+(list.length+others):list.length)+' 首</small></div><div class="nodeBody">'+list.map(song).join('')+'</div></div>'
      }).join('')
    return '<div class="node artistNode" data-artist="'+esc(name)+'"><div class="nodeHead">'+fold(open)+'<input class="artistName" maxlength="160" value="'+esc(name)+'" aria-label="藝人名稱"><small>'+new Set([...node.singles,...[...node.albums.values()].flat()]).size+' 首</small></div><div class="nodeBody"'+(open?'':' hidden')+'>'+groups+'</div></div>'
  }).join('')
  const body='<section class="coverEditor treeEditor"><p class="treeHint">改名只會移動所選的歌曲；改成已存在的名稱會合併。</p><div class="tree">'+tree+
    '</div><p role="alert"></p><div class="editorActions"><button class="pill">儲存</button></div></section>'
  if(mobile)show('編輯 '+picked.length+' 首歌曲',body)
  else dialog('編輯 '+picked.length+' 首歌曲',body)
  const pane=modal.querySelector('.treeEditor')
  for(const node of pane.querySelectorAll('.artistNode'))
    if(node.querySelector('.nodeBody').hidden)node.querySelector('.fold').setAttribute('aria-expanded','false')
  pane.onclick=e=>{
    const b=e.target.closest('.fold')
    if(!b)return
    const body=b.closest('.node').querySelector('.nodeBody'), open=body.hidden
    body.hidden=!open
    b.setAttribute('aria-expanded',String(open))
  }
  let summary=null
  pane.oninput=e=>{
    // One title per song, even when it is shown under several albums.
    if(e.target.matches('.songTitle'))for(const f of pane.querySelectorAll('.songTitle'))
      if(f!==e.target && f.dataset.id===e.target.dataset.id)f.value=e.target.value
    summary=null
    pane.querySelector('.pill').textContent='儲存'
    pane.querySelector('[role=alert]').textContent=''
  }
  pane.querySelector('.pill').onclick=()=>{
    const error=s=>pane.querySelector('[role=alert]').textContent=s
    if(source!==(mobile?db:catalogData))return error('曲庫已變更，請重新開啟編輯')
    const titles=new Map([...pane.querySelectorAll('.songTitle')].map(f=>[f.dataset.id,f.value.trim()]))
    const artistNames=[...pane.querySelectorAll('.artistNode')].map(node=>({from:node.dataset.artist,to:node.querySelector('.artistName').value.trim(),node}))
    if([...titles.values()].some(t=>!t) || artistNames.some(a=>!a.to))return error('請填寫歌名和藝人')
    const next=structuredClone(source)
    const tracks=new Map(next.tracks.map(t=>[t.id,t]))
    const notes=[]
    const renamed=new Map(artistNames.map(a=>[a.from,a.to]))
    const otherArtists=new Set([...source.tracks.filter(t=>!chosen.has(t.id)).map(t=>t.artist),...source.albums.map(a=>a.artist)])
    for(const {from,to} of artistNames){
      if(to===from)continue
      const count=picked.filter(t=>t.artist===from).length
      if(otherArtists.has(to) || artistNames.some(a=>a.from!==from && (a.to===to)))notes.push('「'+from+'」的 '+count+' 首歌將併入藝人「'+to+'」')
    }
    for(const t of picked){
      const k=tracks.get(t.id), title=titles.get(t.id)
      if(title!==(k.title||k.name))k.title=k.name=title
      k.artist=renamed.get(t.artist)
    }
    // Album moves: only the selected songs listed under the album leave it.
    const touched=new Set()
    for(const node of pane.querySelectorAll('.albumNode[data-album]:not([data-album=""])')){
      const from=next.albums.find(a=>a.id===node.dataset.album)
      const name=node.querySelector('.albumName').value.trim()
      if(!from || name===from.title)continue
      const moving=new Set([...node.querySelectorAll('.songTitle')].map(f=>f.dataset.id))
      const owner=renamed.get(node.closest('.artistNode').dataset.artist)
      from.entries=from.entries.filter(e=>!moving.has(e.trackId))
      from.entries.forEach((e,i)=>e.number=i+1)
      touched.add(from)
      if(!name){
        for(const k of moving)if(!next.albums.some(a=>a.entries.some(e=>e.trackId===k)) && !next.singles.includes(k))next.singles.push(k)
        continue
      }
      let dest=next.albums.find(a=>a!==from && a.title===name && a.artist===owner) || next.albums.find(a=>a!==from && a.title===name)
      if(dest && source.albums.some(a=>a.id===dest.id))notes.push(moving.size+' 首歌將併入專輯「'+name+'」')
      if(!dest){
        dest={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),title:name,artist:owner,year:0,entries:[]}
        next.albums.push(dest)
      }
      for(const k of moving)if(!dest.entries.some(e=>e.trackId===k))dest.entries.push({trackId:k,number:dest.entries.length+1})
      next.singles=next.singles.filter(k=>!moving.has(k))
      touched.add(dest)
    }
    const gone=new Set(next.albums.filter(a=>!a.entries.length).map(a=>a.id))
    next.albums=next.albums.filter(a=>!gone.has(a.id))
    for(const p of next.playlists||[])if(gone.has(p.coverAlbum))p.coverAlbum=null
    // An album keeps an artist that still sings on it.
    for(const a of next.albums){
      const credits=a.entries.map(e=>tracks.get(e.trackId)?.artist).filter(Boolean)
      if(credits.length && !credits.includes(a.artist))a.artist=renamed.has(a.artist)&&credits.includes(renamed.get(a.artist))?renamed.get(a.artist):credits[0]
    }
    const left=new Set([...next.tracks.map(t=>t.artist),...next.albums.map(a=>a.artist)])
    for(const [from,to] of renamed){
      if(from===to || left.has(from))continue
      if(next.artistCovers[from] && !next.artistCovers[to])next.artistCovers[to]=next.artistCovers[from]
      delete next.artistCovers[from]
    }
    if(notes.length && summary!==notes.join('\n')){
      summary=notes.join('\n')
      pane.querySelector('.pill').textContent='確認合併'
      return error(notes.join('；')+'。合併後無法復原，確認後按「確認合併」。')
    }
    for(const [from,to] of renamed)if(from!==to && !left.has(from)){
      homePins.renameArtist(from,to)
      // Keep an open artist page on the artist that now holds its songs.
      if(mobile){ if(subject===from)subject=to; if(returnArtist===from)returnArtist=to }
      else{ if(route==='artist' && selected===from)selected=to; if(returnArtist===from)returnArtist=to }
    }
    modal.close()
    commitMetadata(source,next,{type:'tracks',id:ids[0],key:ids[0]})
  }
}
// ---- Shared by the settings and song mode of every platform.
paths.gear = 'M10.37 5.19L10.5 2.52L13.5 2.52L13.63 5.19L15.66 6.03L17.64 4.23L19.77 6.36L17.97 8.34L18.81 10.37L21.48 10.5L21.48 13.5L18.81 13.63L17.97 15.66L19.77 17.64L17.64 19.77L15.66 17.97L13.63 18.81L13.5 21.48L10.5 21.48L10.37 18.81L8.34 17.97L6.36 19.77L4.23 17.64L6.03 15.66L5.19 13.63L2.52 13.5L2.52 10.5L5.19 10.37L6.03 8.34L4.23 6.36L6.36 4.23L8.34 6.03zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'
const libraryTitle = () => (localStorage.libraryName ? localStorage.libraryName + '的音樂庫' : '我的音樂庫')
// A brief sign on the cover that the click was heard.
function flashCover() {
  const art = stage.querySelector('.stageArt,.scene')
  if (!art) return
  art.querySelector('.coverFlash')?.remove()
  const sign = document.createElement('span')
  sign.className = 'coverFlash'
  sign.innerHTML = icon(playPaused() ? 'play' : 'pause')
  sign.onanimationend = () => sign.remove()
  art.append(sign)
}
// ---- The list of music sites.
function siteSettings() {
  dialog(
    '網站清單',
    '<section class="siteSettings"><small class="hint">長按可拖曳排序，第一個為預設。點一下可編輯。</small><div class="siteOrder">' +
      siteList
        .map((s) => '<div class="row" data-edit="' + esc(s.id) + '" role="button" tabindex="0" aria-label="編輯 ' + esc(s.name) + '"><span class="siteBadge">' + siteMark(s) + '</span><div class="cut"><b>' + esc(s.name) + '</b><small>' + esc(hostOf(s)) + '</small></div>' +
          '<button class="round dots" data-drop="' + esc(s.id) + '" title="移除" aria-label="移除 ' + esc(s.name) + '"' + (siteList.length < 2 ? ' disabled' : '') + '>' + icon('x') + '</button></div>')
        .join('') + '</div>' +
      '<div class="editorActions"><button class="localImage reset">恢復預設</button><button class="pill add">新增網站</button></div></section>',
    'settings',
  )
  wantIcons(true)
  const root = modal.querySelector('.siteSettings'),
    list = root.querySelector('.siteOrder')
  sortableList(list, modal, (from, to) => {
    const next = siteList.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    saveSites(next)
    siteSettings()
  })
  list.onclick = (e) => {
    const button = e.target.closest('.dots'),
      id = button?.dataset.drop
    if (!button) {
      const row = e.target.closest('[data-edit]')
      return row && siteForm(siteById(row.dataset.edit))
    }
    if (button.disabled || siteList.length < 2) return
    saveSites(siteList.filter((s) => s.id !== id))
    siteSettings()
  }
  list.onkeydown = (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.dataset.edit) return
    e.preventDefault()
    siteForm(siteById(e.target.dataset.edit))
  }
  root.querySelector('.add').onclick = () => siteForm()
  root.querySelector('.reset').onclick = () => {
    // Sites added by hand stay, after the three that LML comes with.
    saveSites([...structuredClone(defaultSites), ...siteList.filter((s) => !defaultSites.some((d) => d.id === s.id))])
    siteSettings()
  }
}
// Adds a site, or changes the one given.
function siteForm(old) {
  dialog(
    old ? '編輯網站' : '新增網站',
    '<section class="siteSettings"><form class="siteForm"><label>名稱<input name="name" maxlength="24" autocomplete="off"></label><label>網址<input name="url" maxlength="300" placeholder="https://" autocomplete="off" spellcheck="false"></label>' +
      '<p role="alert"></p>' +
      '<div class="editorActions"><button type="button" class="localImage cancel">取消</button><button class="pill">' + (old ? '儲存' : '加入') + '</button></div></form></section>',
    'sites',
  )
  const form = modal.querySelector('.siteForm')
  if (old) for (const n of ['name', 'url']) form.elements[n].value = old[n] || ''
  // On a phone the keyboard would cover the form at once.
  if (typeof LML === 'undefined') form.elements.name.focus()
  form.querySelector('.cancel').onclick = siteSettings
  form.onsubmit = (e) => {
    e.preventDefault()
    const alert = form.querySelector('[role=alert]'),
      value = (n) => form.elements[n].value.trim()
    const link = (text) => {
      try {
        const u = new URL(/^[a-z]+:/i.test(text) ? text : 'https://' + text)
        return u.protocol === 'https:' && u.host.includes('.') ? u.href : ''
      } catch {
        return ''
      }
    }
    const url = link(value('url'))
    if (!value('name')) return (alert.textContent = '請填寫名稱')
    if (!url) return (alert.textContent = '請填寫 https:// 開頭的網址')
    const next = { ...old, id: old?.id || crypto.randomUUID(), name: value('name'), url }
    saveSites(old ? siteList.map((s) => (s.id === old.id ? next : s)) : [...siteList, next])
    nameMusicButton()
    siteSettings()
  }
}
// ---- What a song's file is made of.
function audioInfoIn(id, d) {
  const box = modal.open && modal.querySelector('.audioInfo')
  if (!box || box.dataset.id !== id) return
  const s = d.probe?.streams?.[0] || {},
    f = d.probe?.format || {}
  const kbps = +(s.bit_rate || f.bit_rate || 0) / 1000,
    lossless = /^(flac|alac|pcm_|ape|wavpack|tta)/.test(s.codec_name || ''),
    bits = +s.bits_per_raw_sample || (/^pcm_/.test(s.codec_name || '') && +s.bits_per_sample) || (lossless && /^s16/.test(s.sample_fmt || '') ? 16 : 0),
    source = /^(lossless|lossy)\/(\d+)$/.exec(d.quality || '')
  const channels = { 1: '單聲道', 2: '立體聲' }[s.channels] || (s.channels ? s.channels + ' 聲道' : '')
  const quality = !source ? '' : source[1] === 'lossless' ? '無損 · ' + source[2] / 1000 + ' kHz' : '有損 · 約 ' + source[2] + ' kbps'
  // A lossless file made from a lossy one keeps the quality of where it came from.
  const converted = source && source[1] === 'lossy' && lossless
  const rows = [
    [converted ? '來源音質' : '音質', quality && qualityBadge(d.quality) + ' ' + quality],
    [converted && '目前檔案', converted && '無損格式，但音質仍以來源為準'],
    ['檔案格式', esc(d.ext) + (f.format_long_name ? '（' + esc(f.format_long_name) + '）' : '')],
    ['音訊編碼', esc((s.codec_name || '').toUpperCase()) + (s.profile && s.profile !== 'unknown' ? ' ' + esc(s.profile) : '')],
    ['位元率', kbps ? Math.round(kbps) + ' kbps' : ''],
    ['取樣率', s.sample_rate ? s.sample_rate / 1000 + ' kHz' : ''],
    ['位元深度', bits ? bits + ' bit' : ''],
    ['聲道', channels],
    ['時長', time(+f.duration || d.seconds)],
    ['檔案大小', d.size ? (d.size / 1048576).toFixed(1) + ' MB' : '找不到檔案'],
  ]
  box.lastElementChild.innerHTML =
    '<table>' + rows.filter(([name, value]) => name && value).map(([name, value]) => '<tr><th>' + name + '</th><td>' + value + '</td></tr>').join('') + '</table>' +
    (d.probe ? '' : '<p>' + (typeof LML === 'undefined' ? '缺少 ffprobe' : '無法讀取這個檔案') + '，只能顯示曲庫已有的資料。</p>')
}
