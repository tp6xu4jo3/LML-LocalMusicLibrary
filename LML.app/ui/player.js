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
    (s.album.id ? ' · <span class="artistLink" data-a="album" data-v="' +
      albums.findIndex(a=>a.id===s.album.id) + '">' + esc(s.album.title) + '</span>' : '') +
    '</small></span>'
  $('#total').textContent = time(s.seconds)
  stage.classList.remove('artHidden')
  stage.innerHTML =
    '<canvas class="wave"></canvas>' +
    btn('songMore', 'more', '歌曲選項', 'round stageMore',s.id) +
    btn('stage', 'x', '返回', 'round') +
    '<div class="stageArt"><img src="' + songArt(s) + '"></div>'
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
    // With repeat off the music keeps going: another random pick, as on the home page.
    let more = randomSelection().filter((t) => !queue.includes(t))
    if (!more.length) more = randomSelection().filter((t) => t !== current)
    if (!more.length) {
      audio.currentTime = 0
      return
    }
    queue.push(...more)
    base.push(...more)
  }
  index = (index + d + queue.length) % queue.length
  current = queue[index]
  play()
}
// Play a song right after the current one; a song already waiting in the queue moves there.
function playNext(song) {
  if (!current || !queue.length) return start([song])
  if (song === current) return toast('這首歌正在播放')
  // Positions, not indexOf: a long session can hold the same song more than once.
  for (let at = queue.length - 1; at >= 0; at--)
    if (queue[at] === song && at !== index) {
      queue.splice(at, 1)
      if (at < index) index--
    }
  queue.splice(index + 1, 0, song)
  const was = base.indexOf(song)
  if (was >= 0) base.splice(was, 1)
  base.splice(base.indexOf(current) + 1, 0, song)
  toast('已插入下一首')
  if (modal.open && modal.querySelector('.queueRows')) showQueue(true)
}
function showQueue(keepScroll = false) {
  const top = modal.scrollTop
  dialog('播放佇列', '<small class="hint">長按歌曲即可拖曳排序</small><div class="queueRows">' + rows(queue, false, 'jump') + '</div>')
  const list = modal.querySelector('.queueRows')
  sortableList(list, modal, (from, to) => {
    const [song] = queue.splice(from, 1)
    queue.splice(to, 0, song)
    if (from === index) index = to
    else if (from < index && to >= index) index--
    else if (from > index && to <= index) index++
    showQueue(true)
  })
  if (keepScroll) modal.scrollTop = top
  else list.querySelector('.active')?.scrollIntoView({ block: 'center' })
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
