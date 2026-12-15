'use strict'
function bindScrub(range, move, end) {
  let active = null
  function update(e) {
    const b = range.getBoundingClientRect()
    range.value = range.max * Math.max(0, Math.min(1, (e.clientX - b.x) / b.width))
    move(+range.value)
  }
  range.style.touchAction = 'none'
  range.onpointerdown = (e) => {
    if (active !== null || e.button !== 0) return
    e.preventDefault()
    active = e.pointerId
    range.setPointerCapture(active)
    update(e)
  }
  range.onpointermove = (e) => {
    if (e.pointerId === active) update(e)
  }
  range.onpointerup =
    range.onpointercancel =
    range.onlostpointercapture =
      (e) => {
        if (e.pointerId !== active) return
        if (e.type === 'pointerup') update(e)
        active = null
        end(+range.value)
      }
  range.oninput = () => move(+range.value)
  range.onchange = () => end(+range.value)
}
const Lyrics = (() => {
  const mobile = typeof LML !== 'undefined'
  const track = () => (mobile ? tracks.get(current) : current)
  const clock = () => (mobile ? position : audio.currentTime * 1000)
  const length = () =>
    Math.round((track()?.seconds || 0) * 1000 || (mobile ? duration : audio.duration * 1000) || 1)
  const seekTo = (ms) => {
    if (mobile) seekMobile(ms)
    else audio.currentTime = ms / 1000
  }
  const button = (key, title) =>
    '<button type="button" aria-label="' + title + '" title="' + title + '">' + icon(key) + '</button>'
  let active = false,
    full = false,
    last = -2,
    lines = [],
    edit = null,
    shownId
  const id = () => (mobile ? current : current?.file)
  function close() {
    if (mobile && full) send('focus', { on: stage.classList.contains('immersed') })
    active = full = false
    stage.classList.remove('sing', 'verseFull')
    stage.querySelector('.verses')?.remove()
    if (mobile) motion()
  }
  function toggle() {
    if (active) return close()
    if (!track()) return
    active = true
    render()
  }
  function render() {
    if (!active || !track()) return
    shownId = id()
    try {
      lines = JSON.parse(track().lyrics || '[]')
    } catch {
      lines = []
    }
    if (!Array.isArray(lines)) lines = []
    last = -2
    stage.classList.add('sing')
    const panel = document.createElement('section')
    panel.className = 'verses'
    panel.innerHTML =
      '<nav>' +
      button('expand', '全螢幕歌詞') +
      button('pencil', '編輯歌詞') +
      button('x', '關閉歌詞') +
      '</nav><article>' +
      (lines.map((l) => '<p>' + esc(l.text) + '</p>').join('') || '<p>尚無歌詞</p>') +
      '</article>'
    stage.append(panel)
    const [expand, pencil, x] = panel.querySelectorAll('button')
    expand.onclick = () => {
      full = !full
      stage.classList.toggle('verseFull', full)
      last = -2
      if (mobile) {
        send('focus', { on: full || stage.classList.contains('immersed') })
        motion()
      }
    }
    pencil.onclick = editor
    x.onclick = close
    panel.onclick = (e) => e.stopPropagation()
  }
  function tick() {
    if (edit) {
      if (!edit.drag) {
        edit.range.value = clock()
        edit.paint()
      }
      return
    }
    if (!active || stage.hidden || document.hidden || !lines.length || lines[0].ms == null) return
    let n = lines.findIndex((l) => l.ms > clock())
    n = n < 0 ? lines.length - 1 : n - 1
    const article = stage.querySelector('.verses article')
    if (!article || last === n) return
    last = n
    article.querySelector('.live')?.classList.remove('live')
    const el = article.children[n]
    if (el) {
      el.classList.add('live')
      article.scrollTo({
        top: el.offsetTop - (article.clientHeight - el.offsetHeight) / 2,
        behavior: 'smooth',
      })
    }
  }
  function editor() {
    const root = document.createElement('section')
    root.className = 'lineEditor'
    root.innerHTML =
      '<nav><b>編輯歌詞</b><input hidden type="file" accept=".txt,text/plain"><button>匯入 TXT</button><button>清除時間</button><button class="pill">儲存</button>' +
      button('x', '取消') +
      '</nav><article></article><aside><output></output><input aria-label="歌詞時間" type="range" min="0" step="10" max="' +
      length() +
      '"></aside>'
    document.body.append(root)
    const file = root.querySelector('[type=file]'),
      range = root.querySelector('[type=range]'),
      box = root.querySelector('article'),
      msg = root.querySelector('output')
    const [load, clear, save, cancel] = root.querySelectorAll('nav button')
    const stamp = (ms) => time(ms / 1000) + '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0')
    let focus
    function select(row) {
      focus?.classList.remove('picked')
      focus = row
      row.classList.add('picked')
    }
    function add(l = {}) {
      const row = document.createElement('div')
      row.innerHTML = '<input placeholder="分:秒" aria-label="時間"><input aria-label="歌詞">'
      const [at, txt] = row.children
      txt.value = l.text || ''
      at.value = l.ms == null ? '' : stamp(l.ms)
      row.onfocusin = () => select(row)
      txt.oninput = () => {
        if (row === box.lastChild && txt.value) add()
      }
      txt.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault()
          if (!row.nextSibling) add()
          row.nextSibling.lastChild.focus()
        }
      }
      box.append(row)
    }
    function fill(ls) {
      box.replaceChildren()
      ls.forEach(add)
      add()
      select(box.firstChild)
    }
    fill(lines)
    load.onclick = () => file.click()
    file.onchange = async () => {
      if (file.files[0])
        fill(
          (await file.files[0].text())
            .split(/\r\n?|\n/)
            .filter(Boolean)
            .map((text) => ({ text })),
        )
    }
    clear.onclick = () => {
      for (const row of box.children) row.firstChild.value = ''
    }
    const done = () => {
      root.remove()
      edit = null
    }
    cancel.onclick = done
    const paint = () => {
      range.style.setProperty('--pct', (range.value / range.max) * 100 + '%')
      msg.textContent = stamp(+range.value)
    }
    edit = { range, paint, drag: false, done }
    bindScrub(
      range,
      (v) => {
        edit.drag = true
        focus.firstChild.value = stamp(v)
        paint()
      },
      (v) => {
        edit.drag = false
        seekTo(v)
      },
    )
    save.onclick = () => {
      const result = []
      for (const row of box.children) {
        const text = row.lastChild.value.trim(),
          raw = row.firstChild.value.trim()
        if (!text) continue
        const m = raw.match(/^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/)
        const ms = m ? Math.round((+m[1] * 60 + +m[2]) * 1000) : null
        if (
          (raw && !m) ||
          ms > length() ||
          (result.length &&
            ((result[0].ms == null) !== (ms == null) || (ms != null && ms <= result.at(-1).ms)))
        ) {
          row.firstChild.focus()
          return toast('請全部留空或依序設定每句時間，格式為 分:秒')
        }
        result.push({ ms, text })
      }
      const value = JSON.stringify(result)
      track().lyrics = value
      if (!mobile)
        for (const t of [...songs, ...queue, ...albums.flatMap((a) => a.tracks)])
          if (t.file === id()) t.lyrics = value
      send('lyrics', { id: id(), value })
      done()
      stage.querySelector('.verses')?.remove()
      render()
    }
  }
  new MutationObserver(() => {
    if (stage.hidden) {
      if (active) close()
      return
    }
    if (active && !stage.querySelector('.verses')) {
      if (edit && shownId !== id()) edit.done()
      render()
    }
  }).observe(stage, { childList: true, attributes: true, attributeFilter: ['hidden'] })
  window.addEventListener('resize', () => (last = -2))
  setInterval(() => {
    if ((edit || active) && !document.hidden) tick()
  }, 120)
  return {
    toggle,
    back() {
      if (edit) {
        edit.done()
        return true
      }
      if (active) {
        close()
        return true
      }
      return false
    },
  }
})()
