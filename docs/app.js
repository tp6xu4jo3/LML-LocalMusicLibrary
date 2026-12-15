'use strict'
const $ = (s) => document.querySelector(s),
  audio = $('audio'),
  canvas = $('canvas'),
  g = canvas.getContext('2d')
const tracks = [],
  swatches = ['珊瑚', '湛藍', '暖橙', '紫羅蘭', '薄荷', '銀白']
let ctx,
  analyser,
  fft,
  index = -1
for (const id of ['shuffle', 'prev', 'play', 'next', 'repeat', 'sound']) $('#' + id).innerHTML = icon(id)
$('#add').insertAdjacentHTML('afterbegin', icon('plus'))
for (const [n, label] of swatches.entries()) {
  const b = document.createElement('button')
  b.innerHTML = '<img alt="" src="' + design(n) + '">'
  b.setAttribute('aria-label', label)
  b.onclick = () => theme(n)
  $('.palette').append(b)
}
function theme(n) {
  pattern = n
  document.body.style.setProperty('--glow', palettes[n][0])
  $('.now img').src = design(n)
  Array.from($('.palette').children).forEach((b, i) => b.setAttribute('aria-pressed', i === n))
}
theme(1)
function draw(ms) {
  requestAnimationFrame(draw)
  if (document.hidden || ms - lastFrame < (audio.paused ? 50 : 22)) return
  const dt = Math.min(80, ms - lastFrame)
  lastFrame = ms
  if (analyser && !audio.paused && audio.readyState >= 2) detectDrums(ms)
  spectrum(dt, ms)
  phase += dt * (0.00048 + bass * 0.0006 + mid * 0.00095 + pulse * 0.0012)
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(devicePixelRatio, 1.6)
  if (canvas.width !== Math.floor(w * d) || canvas.height !== Math.floor(h * d)) {
    canvas.width = w * d
    canvas.height = h * d
  }
  g.setTransform(d, 0, 0, d, 0, 0)
  g.clearRect(0, 0, w, h)
  drawImmersion(g, w, h, false, ms)
}
requestAnimationFrame(draw)
function connect() {
  if (!ctx) {
    ctx = new AudioContext()
    const source = ctx.createMediaElementSource(audio)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.45
    fft = new Uint8Array(analyser.frequencyBinCount)
    source.connect(analyser).connect(ctx.destination)
    drum.sensor = ctx.createAnalyser()
    drum.sensor.smoothingTimeConstant = 0
    drum.bins = new Float32Array(drum.sensor.frequencyBinCount)
    source.connect(drum.sensor)
  }
  ctx.resume()
}
function sync() {
  $('#play').innerHTML = icon(audio.paused ? 'play' : 'pause')
  $('#play').setAttribute('aria-label', audio.paused ? '播放' : '暫停')
  $('#state').textContent = index < 0 ? 'LOCAL MUSIC LIBRARY' : audio.paused ? 'PAUSED' : 'NOW PLAYING'
  for (const b of document.querySelectorAll('.controls button,#seek')) b.disabled = index < 0
}
sync()
audio.onpause = audio.onplaying = sync
audio.onseeking = resetDrums
async function play(i) {
  if (!tracks[i]) return
  if (i !== index) {
    const track = tracks[i]
    index = i
    audio.src = track.url
    resetDrums()
    theme(i % 6)
    $('h1').textContent = $('strong').textContent = track.name
    $('#message').textContent = '本機音樂'
    tracks.forEach((t, j) => t.row.setAttribute('aria-current', i === j))
    sync()
  }
  try {
    connect()
    await audio.play()
  } catch (e) {
    if (e.name !== 'AbortError') $('#message').textContent = '無法播放，請改選瀏覽器支援的音檔。'
  }
}
function add(files) {
  const list = Array.from(files).filter(
    (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|opus|m4a|flac|aac)$/i.test(f.name),
  )
  if (!list.length) {
    $('#message').textContent = '請選取音檔，例如 MP3 或 WAV。'
    return
  }
  const start = tracks.length
  for (const file of list) {
    const i = tracks.length,
      name = file.name.replace(/\.[^.]+$/, '')
    const row = document.createElement('button')
    row.innerHTML = '<img alt="" src="' + design(i % 6) + '"><span>' + esc(name) + '</span>'
    row.onclick = () => play(i)
    $('#songs').append(row)
    tracks.push({ row, name, url: URL.createObjectURL(file) })
  }
  document.body.classList.add('loaded')
  $('.queue').hidden = false
  $('#count').textContent = tracks.length + ' 首'
  play(start)
}
$('#add').onclick = () => $('#files').click()
$('#files').onchange = (e) => {
  add(e.target.files)
  e.target.value = ''
}
document.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('drag')
}
document.ondragleave = () => document.body.classList.remove('drag')
document.ondrop = (e) => {
  e.preventDefault()
  document.body.classList.remove('drag')
  add(e.dataTransfer.files)
}
function step(d) {
  const n = tracks.length
  if (n > 1 && $('#shuffle').ariaPressed === 'true') d = 1 + Math.floor(Math.random() * (n - 1))
  play((index + d + n) % n)
}
$('#play').onclick = () => (audio.paused ? play(index) : audio.pause())
$('#next').onclick = audio.onended = () => step(1)
$('#prev').onclick = () => step(-1)
$('#shuffle').onclick = (e) => (e.currentTarget.ariaPressed = e.currentTarget.ariaPressed !== 'true')
$('#repeat').onclick = (e) => (e.currentTarget.ariaPressed = audio.loop = !audio.loop)
$('#sound').onclick = () => {
  audio.muted = !audio.muted
  if (!audio.volume) audio.volume = 0.8
}
audio.onvolumechange = () => {
  $('#volume').value = audio.muted ? 0 : audio.volume
  $('#sound').innerHTML = icon(audio.muted || !audio.volume ? 'mute' : 'sound')
  $('#sound').setAttribute('aria-label', audio.muted ? '取消靜音' : '靜音')
}
$('#volume').oninput = (e) => {
  audio.muted = false
  audio.volume = +e.target.value
}
audio.volume = 0.8
audio.ontimeupdate = audio.ondurationchange = () => {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0
  $('time').textContent = time(audio.currentTime)
  $('time:last-child').textContent = time(duration)
  $('#seek').value = duration ? audio.currentTime / duration : 0
}
$('#seek').oninput = (e) => {
  if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * e.target.value
}
