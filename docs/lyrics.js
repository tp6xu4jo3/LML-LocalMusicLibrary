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
  function clock() {
    if (!mobile) return audio.currentTime * 1000
    if (!running || dragging || !sampledAt) return position
    return Math.min(duration || Infinity, position + Math.min(200, performance.now() - sampledAt))
  }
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
    const follow = document.createElement('button')
    follow.className = 'followTime'
    follow.textContent = '回到時間'
    follow.hidden = true
    panel.append(follow)
    const article = panel.querySelector('article')
    const detach = () => {
      if (lines.length && lines[0].ms != null) follow.hidden = false
    }
    article.addEventListener('wheel', detach, { passive: true })
    article.addEventListener('touchmove', detach, { passive: true })
    article.onpointermove = (e) => {
      if (e.buttons) detach()
    }
    article.tabIndex = 0
    article.onkeydown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'End', 'Home'].includes(e.key)) detach()
    }
    follow.onclick = () => {
      follow.hidden = true
      last = -2
      tick()
    }
    stage.append(panel)
    if (mobile) {
      const sizeLyrics = () =>
        stage.style.setProperty(
          '--timeline-height',
          Math.max(0, stage.clientHeight - stage.querySelector('.timeline').offsetTop) + 'px',
        )
      sizeLyrics()
      const observer = new ResizeObserver(() => {
        if (panel.isConnected) sizeLyrics()
        else observer.disconnect()
      })
      observer.observe(panel)
    }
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
      if (!stage.querySelector('.followTime').hidden) return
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
      '<nav><b>編輯歌詞</b><input hidden type="file" accept=".txt,text/plain"><button>清除時間</button>' +
      button('download', '匯入 TXT') +
      '<button class="pill">儲存</button>' +
      button('x', '取消') +
      '</nav><article></article><aside>' +
      button('play', '播放') +
      '<output></output><input aria-label="歌詞時間" type="range" min="0" step="10" max="' +
      length() +
      '"></aside>'
    document.body.append(root)
    const file = root.querySelector('[type=file]'),
      range = root.querySelector('[type=range]'),
      box = root.querySelector('article'),
      msg = root.querySelector('output')
    const [clear, load, save, cancel] = root.querySelectorAll('nav button')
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
      row.addEventListener('focusin', () => select(row))
      let pressed
      row.onpointerdown = () => {
        select(row)
        pressed = audio.paused ? null : clock()
      }
      row.onclick = (e) => {
        select(row)
        if (e.target !== at && !audio.paused) at.value = stamp(pressed ?? clock())
        pressed = null
      }
      function erase(e) {
        if (e.isComposing || txt.selectionStart || txt.selectionEnd || box.children.length === 1) return
        e.preventDefault()
        const prev = row.previousElementSibling
        if (!prev && txt.value) return
        const target = (prev || row.nextElementSibling).lastChild
        const pos = prev ? target.value.length : 0
        if (prev) target.value += txt.value
        row.remove()
        target.focus()
        target.setSelectionRange(pos, pos)
      }
      txt.addEventListener('paste', (e) => {
        const text = e.clipboardData?.getData('text/plain')
        if (text == null || !/[\r\n]/.test(text)) return
        e.preventDefault()
        const lines = text.replace(/\r\n?/g, '\n').split('\n')
        const prefix = txt.value.slice(0, txt.selectionStart)
        const suffix = txt.value.slice(txt.selectionEnd)
        txt.value = prefix + lines.shift()
        let last = row
        for (let i = 0; i < lines.length; i++) {
          add({ text: lines[i] + (i === lines.length - 1 ? suffix : '') })
          const next = box.lastChild
          last.after(next)
          last = next
        }
        const input = last.lastChild
        input.focus()
        const end = input.value.length - suffix.length
        input.setSelectionRange(end, end)
      })
      txt.onbeforeinput = (e) => {
        if (e.inputType === 'deleteContentBackward') erase(e)
      }
      txt.onkeydown = (e) => {
        if (e.isComposing) return
        if (e.key === 'Backspace') return erase(e)
        if (e.key === 'Enter') {
          e.preventDefault()
          const rest = txt.value.slice(txt.selectionEnd)
          txt.value = txt.value.slice(0, txt.selectionStart)
          add({ text: rest })
          const next = box.lastChild
          row.after(next)
          next.lastChild.focus()
          next.lastChild.setSelectionRange(0, 0)
        }
      }
      box.append(row)
    }
    function fill(ls) {
      box.replaceChildren()
      ls.forEach(add)
      if (!ls.length) add()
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
    const toggle = root.querySelector('aside button')
    toggle.onclick = () => {
      if (mobile) {
        if (hasService) send('toggle')
        else initialPlay('toggle')
      } else action('toggle')
    }
    const paint = () => {
      const name = audio.paused ? '播放' : '暫停'
      if (toggle.dataset.label !== name) {
        toggle.dataset.label = name
        toggle.title = name
        toggle.setAttribute('aria-label', name)
        toggle.innerHTML = icon(audio.paused ? 'play' : 'pause')
      }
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
