'use strict'
const shownSong = () => current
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
function showMini() {
  const s = shownSong(),
    art = $('.miniInfo img')
  art.hidden = !s
  if (s) art.src = songArt(s)
  $('#mini h2').textContent = s ? s.title : 'LML'
  $('.miniQuality').innerHTML = s ? qualityBadge(s.quality) : ''
  $('#mini small').textContent = s ? s.artist || '未指定藝人' : ''
}
function now() {
  if (!current) return
  localStorage.last = current.file
  paintNow()
  $$('.row').forEach((r) => r.classList.toggle('active', r.dataset.file === current.file))
}
// The song in the player bar, song mode and mini window.
function paintNow() {
  const s = shownSong()
  showMini()
  if (!s) {
    $('#now').innerHTML = ''
    $('#total').textContent = '0:00'
    stage.replaceChildren()
    return
  }
  setPattern(s.file)
  $('#now').innerHTML =
    '<span class="nowArt"><img src="' +
    esc(songArt(s)) +
    '"></span><span class="cut"><span class="titleLine"><b>' +
    esc(s.title) +
    '</b>' +
    qualityBadge(s.quality) +
    '</span><small>' +
    artistLink(s.artist) +
    (s.album?.id ? ' · <span class="artistLink" data-a="album" data-v="' +
      albums.findIndex(a=>a.id===s.album.id) + '">' + esc(s.album.title) + '</span>' : '') +
    '</small></span>'
  $('#total').textContent = time(s.seconds)
  stage.classList.remove('artHidden')
  stage.innerHTML =
    '<canvas class="wave"></canvas>' +
    btn('songMore', 'more', '歌曲選項', 'round stageMore',s.id) +
    btn('stage', 'x', '返回', 'round') +
    '<div class="stageArt"><img draggable="false" data-a="coverToggle" src="' + esc(songArt(s)) + '"></div>'
}
const playPaused = () => audio.paused
function setup() {
  if (!ctx) {
    ctx = new AudioContext()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.45
    fft = new Uint8Array(analyser.frequencyBinCount)
    const source = ctx.createMediaElementSource(audio)
    source.connect(analyser)
    Eq.wire(source)
    drum.sensor = ctx.createAnalyser()
    drum.sensor.fftSize = analyser.fftSize
    drum.sensor.smoothingTimeConstant = 0
    drum.bins = new Float32Array(drum.sensor.frequencyBinCount)
    source.connect(drum.sensor)
  }
  ctx.resume()
}
async function play(load = true) {
  if (!current) return
  setup()
  if (load || !audio.src) {
    audio.src = src(current.source)
    now()
    Eq.apply()
    wantLyrics(current)
  }
  try {
    await audio.play()
  } catch (e) {
    if (e.name !== 'AbortError') send('decode', { file: current.source })
  }
}
// album: the one these songs were started from, whose equalizer then applies.
function start(arr, i = 0, random = false, album = null) {
  if (!arr.length) return toast('請先加入歌曲')
  startedAlbum = album?.id || ''
  base = arr.slice()
  shuffled = random
  queue = random ? shuffledCopy(base) : base.slice()
  index = i
  current = queue[i]
  sync()
  play()
}
let startedAlbum = ''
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
function syncToggle(button, paused) {
  button.innerHTML = icon(paused ? 'play' : 'pause')
  button.setAttribute('aria-label', paused ? '播放' : '暫停')
}
function sync() {
  for (const button of $$('[data-a="toggle"]')) syncToggle(button, playPaused())
  $('[data-a="shuffle"]').classList.toggle('active', shuffled)
  const r = $('[data-a="repeat"]')
  r.classList.toggle('active', repeat > 0)
  if (r.classList.toggle('one', repeat === 2) !== (r.dataset.one === 'true') || !r.firstChild) r.innerHTML = icon('repeat')
  r.dataset.one = repeat === 2
  r.title = ['播放完畢後停止', '清單循環', '單曲循環'][repeat]
}
audio.onplay = audio.onpause = sync
audio.onended = () => step(1, true)
function paintRange(r) {
  r.style.setProperty('--pct', r.value * 100 + '%')
  r.style.setProperty('--at', r.value)
}
function syncProgress() {
  paintProgress(audio.currentTime, audio.duration)
}
function paintProgress(at, length) {
  $('#elapsed').textContent = time(at)
  for (const r of [seek, miniSeek]) {
    r.value = at / length || 0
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
  paintVolume(value)
}
function paintVolume(value) {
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
