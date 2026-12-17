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
    edit = null
  const id = () => (mobile ? current : current?.file)
  function close() {
    if (mobile && full) send('focus', { on: stage.classList.contains('immersed') })
    const panel = stage.querySelector('.verses')
    if (panel && !panel.dataset.leaving) {
      panel.dataset.leaving = 'true'
      panel.animate([{transform:'translateY(0)'},{transform:'translateY(100%)'}], slide).onfinish = () => {
        if (panel.isConnected) finishClose()
      }
    } else finishClose()
  }
  const slide = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260, easing:'cubic-bezier(.2,.75,.3,1)' }
  function finishClose() {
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
  let cachedKey, cachedText
  function loaded(key, text) {
    if (!active || track()?.lyrics !== key) return
    cachedKey = key
    cachedText = text
    stage.querySelector('.verses')?.remove()
    render()
  }
  function render() {
    if (!active || !track()) return
    try {
      const value=track().lyrics || '[]'
      if(value.startsWith('sha256:') && cachedKey!==value){
        send('readLyrics',{key:value})
        return
      }
      lines = JSON.parse(value===cachedKey ? cachedText : value)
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
      button('collapse', '收起歌詞') +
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
    panel.animate([{transform:'translateY(100%)'},{transform:'translateY(0)'}], slide)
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
        edit.range.value = edit.same() ? clock() : 0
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
    article.querySelectorAll('.live').forEach((el) => el.classList.remove('live'))
    let first = n
    while (first > 0 && lines[first - 1].ms === lines[n].ms) first--
    const group = Array.from(article.children).slice(Math.max(0, first), n + 1)
    if (group.length) {
      group.forEach((el) => el.classList.add('live'))
      if (!stage.querySelector('.followTime').hidden) return
      const el = group[0],
        height = group.at(-1).offsetTop + group.at(-1).offsetHeight - el.offsetTop
      article.scrollTo({
        top: el.offsetTop - (article.clientHeight - height) / 2,
        behavior: 'smooth',
      })
    }
  }
  function editor() {
    const song = track(),
      songId = id(),
      songLength = length()
    // The clock, play button and scrub bar belong to the song being edited; once playback moves
    // on to another song they stop, so its timing can never be stamped onto this one.
    const same = () => id() === songId
    const elsewhere = () => toast('目前播放的不是這首歌，請先切回這首歌再調整時間')
    const root = document.createElement('section')
    root.className = 'lineEditor'
    root.innerHTML =
      '<nav><b>編輯歌詞</b><input hidden type="file" accept=".txt,.lrc,text/plain"><span class="lyricTools"><button>-0.25s</button><button>清除時間</button>' +
      button('download', '匯入 TXT / LRC') + button('upload', '匯出 LRC') + '</span><button>教學</button>' +
      '<button class="pill">儲存</button>' +
      button('x', '取消') +
      '</nav><article></article><aside>' +
      button('play', '播放') +
      '<output></output><input aria-label="歌詞時間" type="range" min="0" step="10" max="' +
      songLength +
      '"></aside>'
    document.body.append(root)
    const file = root.querySelector('[type=file]'),
      range = root.querySelector('[type=range]'),
      box = root.querySelector('article'),
      msg = root.querySelector('output')
    const [offset, clear, load, exportLrc, help, save, cancel] = root.querySelectorAll('nav button')
    const undo = []
    const snapshot = () => Array.from(box.children, r => ({ raw:r.children[1].value,text:r.lastChild.value }))
    const caret = () => {
      const field = document.activeElement, row = field?.parentElement
      if (row?.parentElement !== box) return null
      return { row: Array.prototype.indexOf.call(box.children, row), field: Array.prototype.indexOf.call(row.children, field), start: field.selectionStart, end: field.selectionEnd }
    }
    function remember() { undo.push({ rows: snapshot(), caret: caret() }); if (undo.length > 100) undo.shift() }
    const parseTime = raw => { const m = raw.match(/^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/); return m ? Math.round((+m[1]*60 + +m[2])*1000) : null }
    root.addEventListener('keydown',e=>{
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        const previous=undo.pop()
        if(!previous) return
        const at=previous.caret || caret()
        fill(previous.rows)
        if(!at) return
        const field=box.children[Math.min(at.row,box.children.length-1)].children[at.field]
        field.focus()
        if(at.start!=null) field.setSelectionRange(Math.min(at.start,field.value.length),Math.min(at.end,field.value.length))
      }
    })
    const stamp = (ms) => time(ms / 1000) + '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0')
    let focus
    function select(row) {
      focus?.classList.remove('picked')
      focus = row
      row.classList.add('picked')
    }
    function add(l = {}) {
      const row = document.createElement('div')
      row.innerHTML = '<button class="stampRow" type="button" aria-label="記錄目前播放時間" title="記錄目前播放時間">'+icon('stopwatch')+'</button><input placeholder="分:秒" aria-label="時間"><input aria-label="歌詞">'
      const [mark, at, txt] = row.children
      txt.value = l.text || ''
      at.value = l.raw ?? (l.ms == null ? '' : stamp(l.ms))
      row.addEventListener('focusin', () => select(row))
      const markTime = () => { if (!same()) return elsewhere(); remember(); select(row); at.value = stamp(clock()) }
      mark.onclick = markTime
      at.addEventListener('click',markTime)
      for (const field of [at,txt]) field.addEventListener('beforeinput',e=>{
        if (!e.isComposing && !(field===txt && e.inputType==='deleteContentBackward' && !txt.selectionStart && !txt.selectionEnd && box.children.length>1)) remember()
      })
      function erase(e) {
        if (e.isComposing || txt.selectionStart || txt.selectionEnd || box.children.length === 1) return
        e.preventDefault()
        remember()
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
        remember()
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
          remember()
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
      if (!file.files[0]) return
      const data=await file.files[0].text()
      remember()
      if (/\.lrc$/i.test(file.files[0].name)) {
        const parsed=[]
        const adjustment=Number(data.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0)
        for(const line of data.split(/\r\n?|\n/)) {
          const tags=[...line.matchAll(/\[(\d+:[0-5]?\d(?:\.\d{1,3})?)\]/g)]
          const text=line.replace(/\[\d+:[0-5]?\d(?:\.\d{1,3})?\]/g,'').trim()
          if(text) for(const tag of tags) parsed.push({ms:Math.max(0,parseTime(tag[1])-adjustment),text})
        }
        parsed.sort((a,b)=>a.ms-b.ms)
        if (!parsed.length) return toast('找不到有效 LRC 時間標記')
        fill(parsed)
      } else fill(data.split(/\r\n?|\n/).filter(Boolean).map(text=>({text})))
      file.value=''
    }
    exportLrc.onclick=()=>{
      const records=snapshot().filter(r=>r.text.trim())
      if(records.some(r=>parseTime(r.raw)==null)) return toast('匯出 LRC 前請設定每句時間')
      const blob=new Blob([records.map(r=>'['+r.raw+']'+r.text).join('\n')],{type:'text/plain;charset=utf-8'})
      if (mobile || !window.previewHost) { send('exportLyrics',{name:(song.title||song.name||'lyrics')+'.lrc',value:records.map(r=>'['+r.raw+']'+r.text).join('\n')}); return }
      const url=URL.createObjectURL(blob), link=document.createElement('a')
      link.href=url;link.download=(song.title||'lyrics')+'.lrc';link.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    }
    help.onclick=()=>{
      const panel=document.createElement('dialog')
      panel.className = 'lyricHelp'
      panel.innerHTML = '<div class="heading"><h2>歌詞編輯教學</h2>' + button('x','關閉') + '</div>' +
        '<p>貼上多行文字，或匯入 TXT／LRC。每行會成為一句歌詞。</p>' +
        '<p>拖曳進度條定位，點碼表或時間欄記錄當前時間。點文字欄只會編輯文字。</p>' +
        '<p>按 -0.25s 將已設定的時間全部提前 0.25 秒，最早為 0 秒。按 Ctrl+Z 復原。</p>' +
        '<p>儲存前請依序設定每句的時間，或全部清除。可用匯出按鈕另存 LRC。</p>'
      panel.oncancel=e=>e.preventDefault();root.append(panel);panel.querySelector('button').onclick=()=>{panel.close();panel.remove()};panel.showModal()
    }
    offset.onclick=()=>{ remember();for(const row of box.children){const at=row.children[1],v=parseTime(at.value);if(v!=null)at.value=stamp(Math.max(0,v-250))} }
    clear.onclick = () => {
      remember()
      for (const row of box.children) row.children[1].value = ''
    }
    const done = () => {
      root.remove()
      edit = null
    }
    cancel.onclick = done
    const toggle = root.querySelector('aside button')
    toggle.onclick = () => {
      if (!same()) return elsewhere()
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
    edit = { range, paint, drag: false, done, same }
    bindScrub(
      range,
      (v) => {
        edit.drag = true
        paint()
      },
      (v) => {
        edit.drag = false
        if (same()) seekTo(v)
        else elsewhere()
      },
    )
    save.onclick = () => {
      const result = []
      for (const row of box.children) {
        const text = row.lastChild.value.trim(),
          raw = row.children[1].value.trim()
        if (!text) continue
        const m = raw.match(/^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/)
        const ms = m ? Math.round((+m[1] * 60 + +m[2]) * 1000) : null
        if (
          (raw && !m) ||
          ms > songLength ||
          (result.length &&
            ((result[0].ms == null) !== (ms == null) || (ms != null && ms < result.at(-1).ms)))
        ) {
          row.children[1].focus()
          return toast('請全部留空或依序設定每句時間，格式為 分:秒')
        }
        result.push({ ms, text })
      }
      const value = JSON.stringify(result)
      song.lyrics = value
      if (!mobile)
        for (const t of [...songs, ...queue, ...albums.flatMap((a) => a.tracks)])
          if (t.file === songId) t.lyrics = value
      send('lyrics', { id: songId, value })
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
    if (active && !stage.querySelector('.verses')) render()
  }).observe(stage, { childList: true, attributes: true, attributeFilter: ['hidden'] })
  window.addEventListener('resize', () => (last = -2))
  setInterval(() => {
    if ((edit || active) && !document.hidden) tick()
  }, 120)
  return {
    toggle,loaded,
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
