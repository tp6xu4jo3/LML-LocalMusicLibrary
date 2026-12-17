'use strict'
const paths = {
  pin: 'M15 3l6 6-4 1-3 5-5-5 5-3zM9 15l-6 6',
  stopwatch: 'M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14M9 3h6M12 3v4M12 10v4l3 2',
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
  collapse: 'M5 9l7 7 7-7',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  queue: 'M3 5h18M3 12h10M3 19h10M17 11l5 4-5 4z',
  expand: 'M4 9V4h5M15 4h5v5m0 6v5h-5M4 15v5h5',
  shuffle: 'M2 6h3c6 0 7 12 13 12h4m-4-4 4 4-4 4M2 18h3q2 0 4-3m5-6q2-3 4-3h4m-4-4 4 4-4 4',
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
  levels.fill(0)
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
function resetDrums() {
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
  const age = ms - lastBeat
  if (age < 0 || age > 450 || !pulse) return 1
  return 1 + 0.137 * pulse * (1 - Math.exp(-age / 17)) * Math.exp(-age / 410) * (1 - (age / 450) ** 2)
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
  } else g.translate(w * (0.5 + 0.046 * (px - 0.5)), h * ((compact ? 0.38 : 0.48) + 0.04 * (py - 0.5)))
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
const matchesQuery = (q, ...fields) => fields.some(v => String(v ?? '').toLocaleLowerCase().includes(q.toLocaleLowerCase()))

// The hosts supply callbacks; presentation and action order are shared.
function actionMenu(items, emit) {
  const rank = name => /永久|刪除|確定移除/.test(name) ? 5 :
    /移出|移除/.test(name) ? 4 : /封面|本機選擇/.test(name) ? 3 :
    /更改|命名|編輯/.test(name) ? 2 : /跳轉/.test(name) ? 1 : 0
  return '<div class="actionMenu">' + items.filter(Boolean)
    .sort((a,b)=>rank(a.name)-rank(b.name))
    .map(item=>emit(item,item.danger || rank(item.name)===5 ? 'choice danger':'choice')).join('')+'</div>'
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
function orderedCards(d, records, kind, resolve){
  const ordered=[...d.parent.children].map(el=>resolve(el.dataset.v))
  if(ordered.length!==records.length || new Set(ordered).size!==records.length || ordered.some(x=>!x))return records
  if(d.parent.closest('.catalog,.sortLists'))return ordered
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

function actionPopup(anchor, items) {
  document.querySelector('.actionPopup')?.remove()
  const pop = document.createElement('section')
  pop.className = 'actionPopup'
  pop.innerHTML = actionMenu(items.map(([name,run,danger],i)=>({name,run,danger,i})),
    ({name,i},style)=>'<button class="'+style+'" data-index="'+i+'">'+esc(name)+'</button>')
  const host = anchor.closest('dialog') || document.body
  host.append(pop)
  const rect = anchor.getBoundingClientRect()
  const left = Math.max(8,Math.min(innerWidth-pop.offsetWidth-8,rect.right-pop.offsetWidth))
  const top = rect.bottom+6+pop.offsetHeight < innerHeight ? rect.bottom+6 : rect.top-6-pop.offsetHeight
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
    (single?'<small>原創封面</small><div class="coverGrid">'+picks+'</div><button class="localImage">'+icon('download')+'從本機上傳</button>':'')+
    '<p role="alert"></p><button class="pill">儲存</button></section>'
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
      if(artist?records.some(t=>t.artist===name):next.albums.some(a=>a.title===name))
        return error('已有同名'+label+'，請編輯歌曲來移動歸屬')
      if(artist){
        for(const t of records)if(t.artist===id)t.artist=name
        if(next.artistCovers[id])next.artistCovers[name]=next.artistCovers[id]
        delete next.artistCovers[id]
      }else next.albums.find(a=>a.id===id).title=name
    }
    const key=artist?name:id
    modal.close()
    if(mobile){
      if(artist && name!==id){
        homePins.renameArtist(id,name)
        if(subject===id)subject=name
        if(returnArtist===id)returnArtist=name
      }
      const {tracks,albums,singles,artistCovers,playlists}=next
      send('save',{tracks,albums,singles,artistCovers,playlists, ...(jpeg?{preset:{type,id:key,jpeg}}:{})})
    }else{
      next.tracks=next.tracks.filter((t,i)=>t.artist!==source.tracks[i].artist||t.title!==source.tracks[i].title)
        .map(({id,title,artist})=>({id,title,artist}))
      delete next.playlists
      send('metadata',{value:JSON.stringify(next),type,id,key,jpeg})
    }
  }
}
