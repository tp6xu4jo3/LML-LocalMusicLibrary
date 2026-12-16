'use strict'
const mini = $('#mini'),
  miniSeek = $('#miniSeek')
let miniPress = null
function hideMiniControls() {
  miniPress = null
  mini.classList.remove('showBar')
  if (mini.contains(document.activeElement)) document.activeElement.blur()
}
mini.onpointerenter = () => mini.classList.add('showBar')
mini.onpointerleave = () => mini.classList.remove('showBar')
window.addEventListener('blur', hideMiniControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hideMiniControls()
})
mini.onkeydown = (e) => {
  if (e.key === 'Tab') mini.classList.add('showBar')
}
mini.onpointerdown = (e) => {
  miniPress = null
  if (e.button || !e.isPrimary || e.target.closest('button,input,.miniBar')) return
  miniPress = { id: e.pointerId, x: e.screenX, y: e.screenY }
}
mini.onpointermove = (e) => {
  mini.classList.add('showBar')
  if (!miniPress || e.pointerId !== miniPress.id || !(e.buttons & 1)) return
  if (Math.hypot(e.screenX - miniPress.x, e.screenY - miniPress.y) < 5) return
  miniPress = null
  send('drag')
}
mini.onpointercancel = () => {
  miniPress = null
}
mini.onclick = (e) => {
  if (!e.target.closest('button,input,.miniBar') && (miniPress || e.detail === 0)) switchMini()
  miniPress = null
}
function now() {
  const s = current
  if (!s) return
  setPattern(s.file)
  const art = $('.miniInfo img')
  art.src = songArt(s)
  art.hidden = false
  $('#mini h2').textContent = s.title
  $('#mini small').textContent = s.artist || '未指定藝人'
  localStorage.last = s.file
  $('#now').innerHTML =
    '<img src="' +
    songArt(s) +
    '"><span class="cut"><b>' +
    esc(s.title) +
    '</b><small>' +
    artistLink(s.artist) +
    '</small></span>'
  $('#total').textContent = time(s.seconds)
  stage.innerHTML =
    '<canvas class="wave"></canvas>' +
    btn('stage', 'x', '返回', 'round') +
    '<div><img src="' +
    songArt(s) +
    '"><h2 class="cut">' +
    esc(s.title) +
    '</h2><small>' +
    artistLink(s.artist) +
    '　·　' +
    (s.album.id
      ? '<span class="artistLink" data-a="album" data-v="' +
        albums.findIndex((a) => a.id === s.album.id) +
        '">' +
        esc(s.album.title) +
        '</span>'
      : esc(s.album.title)) +
    '</small></div>'
  $$('.row').forEach((r) => r.classList.toggle('active', r.dataset.file === s.file))
}
function setup() {
  if (!ctx) {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.45
    fft = new Uint8Array(analyser.frequencyBinCount)
    const source = ctx.createMediaElementSource(audio)
    source.connect(analyser)
    drum.sensor = ctx.createAnalyser()
    drum.sensor.fftSize = analyser.fftSize
    drum.sensor.smoothingTimeConstant = 0
    drum.bins = new Float32Array(drum.sensor.frequencyBinCount)
    source.connect(drum.sensor)
    analyser.connect(ctx.destination)
  }
  ctx.resume()
}
async function play(load = true) {
  if (!current) return
  setup()
  if (load || !audio.src) {
    audio.src = src(current.source)
    now()
  }
  try {
    await audio.play()
  } catch (e) {
    if (e.name !== 'AbortError') send('decode', { file: current.source })
  }
}
function start(arr, i = 0, random = false) {
  if (!arr.length) return toast('請先加入歌曲')
  base = arr.slice()
  shuffled = random
  queue = random ? shuffledCopy(base) : base.slice()
  index = i
  current = queue[i]
  sync()
  play()
}
function step(d, auto = false) {
  if (!queue.length) return
  if (auto && repeat === 2) {
    audio.currentTime = 0
    play(false)
    return
  }
  if (auto && index === queue.length - 1 && !repeat) {
    audio.currentTime = 0
    return
  }
  index = (index + d + queue.length) % queue.length
  current = queue[index]
  play()
}
function sync() {
  for (const button of $$('[data-a="toggle"]')) {
    button.innerHTML = icon(audio.paused ? 'play' : 'pause')
    button.setAttribute('aria-label', audio.paused ? '播放' : '暫停')
  }
  $('[data-a="shuffle"]').classList.toggle('active', shuffled)
  const r = $('[data-a="repeat"]')
  r.classList.toggle('active', repeat > 0)
  r.classList.toggle('one', repeat === 2)
  r.innerHTML = icon('repeat')
  r.title = ['播放完畢後停止', '清單循環', '單曲循環'][repeat]
}
audio.onplay = audio.onpause = sync
audio.onended = () => step(1, true)
function paintRange(r) {
  r.style.setProperty('--pct', r.value * 100 + '%')
}
function syncProgress() {
  $('#elapsed').textContent = time(audio.currentTime)
  const ratio = audio.currentTime / audio.duration || 0
  for (const r of [seek, miniSeek]) {
    r.value = ratio
    paintRange(r)
  }
}
audio.ontimeupdate = audio.ondurationchange = audio.onemptied = syncProgress
seek.oninput = miniSeek.oninput = (e) => {
  if (Number.isFinite(audio.duration)) audio.currentTime = e.target.value * audio.duration
  syncProgress()
}
const miniVolume = $('#miniVolume')
vol.value = localStorage.volume ?? 0.65
vol.oninput = miniVolume.oninput = function () {
  const value = this.value
  localStorage.volume = value
  audio.volume = +value
  for (const slider of [vol, miniVolume]) {
    slider.value = value
    slider.title = Math.round(value * 100) + '%'
    paintRange(slider)
  }
  for (const button of $$('[data-a=mute]')) {
    button.innerHTML = icon(+value ? 'sound' : 'mute')
    button.title = +value ? '靜音' : '取消靜音'
    button.setAttribute('aria-label', button.title)
  }
}
vol.oninput()

let miniFallback
function finishMiniSwitch() {
  clearTimeout(miniFallback)
  document.body.classList.remove('swapping')
}
function switchMini() {
  if (document.body.classList.contains('swapping')) return
  document.body.classList.add('swapping')
  requestAnimationFrame(() => requestAnimationFrame(() => send('mini')))
  clearTimeout(miniFallback)
  miniFallback = setTimeout(finishMiniSwitch, 4000)
}
