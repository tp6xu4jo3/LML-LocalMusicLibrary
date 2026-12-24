'use strict'
// The equalizer, for songs LML itself plays. One set of sliders is in force at a time: the song's
// own, else its album's, else the one for this computer ("環境"). Kept on this device only.
const Eq = (() => {
  const bands = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
    limit = 12
  const flat = () => bands.map(() => 0)
  const blank = (mode) => ({ mode, use: '1', sets: [{ id: '1', name: '設定 1', gains: flat() }] })
  let kept = { env: blank('on'), albums: {}, songs: {} }
  try {
    const read = JSON.parse(localStorage.eq)
    if (read.env.sets.length) kept = { env: read.env, albums: read.albums || {}, songs: read.songs || {} }
  } catch {}
  let filters = null,
    preamp,
    draft = null
  const layerNames = { env: '環境', album: '專輯', song: '歌曲' }
  // One layer's settings as they are heard now: what is being adjusted counts before it is saved.
  function layer(kind, id) {
    if (draft && draft.kind === kind && draft.id === id) return draft.now
    return kind === 'env' ? kept.env : (kind === 'album' ? kept.albums : kept.songs)[id]
  }
  const setOf = (l) => l.sets.find((s) => s.id === l.use) || l.sets[0]
  // The album a song is heard from: the one it was started in, else the only one that has it.
  function albumOf(song) {
    const homes = albums.filter((a) => a.entries.some((e) => e.trackId === song.file))
    return homes.find((a) => a.id === startedAlbum) || (homes.length === 1 ? homes[0] : null)
  }
  function inForce(song) {
    const album = song && albumOf(song)
    for (const [kind, id] of [song && ['song', song.file], album && ['album', album.id], ['env', '']].filter(Boolean)) {
      const l = layer(kind, id)
      if (!l || l.mode === 'follow') continue
      return { kind, album, off: l.mode === 'off', set: setOf(l) }
    }
    return { kind: 'env', album, off: true, set: null }
  }
  function wire(source) {
    preamp = ctx.createGain()
    filters = bands.map((hz) => {
      const f = ctx.createBiquadFilter()
      f.type = 'peaking'
      f.frequency.value = hz
      f.Q.value = 1.41
      return f
    })
    ;[source, preamp, ...filters, ctx.destination].reduce((a, b) => (a.connect(b), b))
    apply(true)
  }
  function apply(now = false) {
    if (!filters) return
    const found = inForce(current),
      gains = found.off ? flat() : found.set.gains
    const set = (param, v) => {
      if (now) param.value = v
      else param.setTargetAtTime(v, ctx.currentTime, 0.025)
    }
    filters.forEach((f, i) => set(f.gain, gains[i]))
    set(preamp.gain, 10 ** (-peak(gains) / 20))
  }
  // The most the bands add up to anywhere: played that much softer, nothing clips.
  const steps = 160
  const probe = Float32Array.from({ length: steps }, (_, i) => 20 * 1000 ** (i / (steps - 1)))
  function peak(gains) {
    if (gains.every((g) => g <= 0)) return 0
    let sum = new Float32Array(steps)
    const mag = new Float32Array(steps),
      angle = new Float32Array(steps)
    bands.forEach((hz, i) => {
      const f = new BiquadFilterNode(ctx, { type: 'peaking', frequency: hz, Q: 1.41, gain: gains[i] })
      f.getFrequencyResponse(probe, mag, angle)
      sum = sum.map((v, k) => v + 20 * Math.log10(mag[k]))
    })
    return Math.max(0, ...sum)
  }
  // ---- The page.
  let targets = []
  const dirty = () => !!draft && JSON.stringify(draft.now) !== draft.was
  function take(target) {
    const stored = layer(target.kind, target.id) || blank(target.kind === 'env' ? 'on' : 'follow')
    draft = null
    draft = { ...target, was: JSON.stringify(stored), now: structuredClone(stored) }
  }
  // kind: whose settings to open with. Every way in leads to this one page.
  function open(kind = 'env', song = null, album = null) {
    if (song) album = albumOf(song)
    targets = [{ kind: 'env', id: '', name: '' }]
    if (album) targets.push({ kind: 'album', id: album.id, name: album.title })
    if (song) targets.push({ kind: 'song', id: song.file, name: song.title })
    take(targets.find((t) => t.kind === kind) || targets[0])
    paint()
  }
  const text = (g) => (g > 0 ? '+' : '') + g
  function paint(naming = '') {
    const l = draft.now,
      env = draft.kind === 'env',
      set = setOf(l),
      idle = l.mode !== 'on'
    const modes = env ? [['on', '開啟'], ['off', '關閉']] : [['follow', '沿用上層'], ['on', '使用這裡的設定'], ['off', '關閉 EQ']]
    dialog(
      '等化器（EQ）',
      '<section class="eqPage"><div class="eqTargets" role="tablist" aria-label="目標">' +
        targets.map((t) => '<button role="tab" data-target="' + t.kind + '" aria-selected="' + (t.kind === draft.kind) + '"><b>' + layerNames[t.kind] +
          '</b>' + (t.name ? '<small>' + esc(t.name) + '</small>' : '') + '</button>').join('') +
        '</div><p class="eqNow" aria-live="polite"></p><div class="eqModes" role="group" aria-label="開關">' +
        modes.map(([m, name]) => '<button data-mode="' + m + '" aria-pressed="' + (l.mode === m) + '">' + name + '</button>').join('') + '</div>' +
        '<fieldset' + (idle ? ' disabled' : '') + '>' +
        (naming
          ? '<div class="eqSets"><input class="eqName" maxlength="24" aria-label="設定名稱" value="' + esc(naming === 'new' ? nextName(l) : set.name) +
            '"><button data-name="' + naming + '" class="soloFilter">確定</button><button data-name="" class="soloFilter">返回</button></div>'
          : '<div class="eqSets"><select aria-label="設定組">' +
            l.sets.map((s) => '<option value="' + esc(s.id) + '"' + (s === set ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
            '</select><button data-do="new" class="soloFilter">另存新檔</button><button data-do="rename" class="soloFilter">改名</button><button data-do="remove" class="soloFilter"' +
            (l.sets.length < 2 ? ' disabled' : '') + '>刪除</button></div>') +
        '<div class="eqBands">' +
        bands.map((hz, i) => '<label><output>' + text(set.gains[i]) + '</output><input type="range" min="-' + limit + '" max="' + limit +
          '" step="0.5" value="' + set.gains[i] + '" data-band="' + i + '" aria-label="' + (hz < 1000 ? hz : hz / 1000 + 'k') + ' Hz"><span>' +
          (hz < 1000 ? hz : hz / 1000 + 'k') + '</span></label>').join('') +
        '</div></fieldset><small class="eqNote">只影響 LML 播放的歌，不影響分頁網站。設定存在這台電腦，不在曲庫備份內。</small>' +
        '<div class="editorActions"><button class="localImage" data-do="flat"' + (idle ? ' disabled' : '') + '>重設為平坦</button>' +
        '<button class="localImage" data-do="cancel">取消</button><button class="pill" data-do="save">儲存</button></div></section>',
      env && targets.length === 1 ? 'settings' : '',
    )
    const page = modal.querySelector('.eqPage')
    for (const r of page.querySelectorAll('.eqBands input')) {
      shade(r)
      r.oninput = () => {
        set.gains[+r.dataset.band] = +r.value
        r.parentElement.querySelector('output').textContent = text(+r.value)
        shade(r)
        heard()
      }
      r.ondblclick = () => {
        r.value = 0
        r.oninput()
      }
    }
    const select = page.querySelector('select')
    if (select) select.onchange = () => {
      l.use = select.value
      paint()
    }
    const name = page.querySelector('.eqName')
    if (name) {
      name.select()
      name.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) named(naming, name.value)
      }
    }
    page.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b) return
      e.stopPropagation()
      if (b.dataset.target) leave(() => {
        take(targets.find((t) => t.kind === b.dataset.target))
        paint()
      })
      else if (b.dataset.mode) {
        l.mode = b.dataset.mode
        paint()
      } else if (b.dataset.name !== undefined) named(b.dataset.name, name.value)
      else if (b.dataset.do === 'new' || b.dataset.do === 'rename') paint(b.dataset.do)
      else if (b.dataset.do === 'remove') {
        l.sets = l.sets.filter((s) => s !== set)
        l.use = l.sets[0].id
        paint()
      } else if (b.dataset.do === 'flat') {
        set.gains = flat()
        paint()
      } else if (b.dataset.do === 'cancel') modal.close()
      else if (b.dataset.do === 'save') {
        save()
        modal.close()
        toast('已儲存等化器設定')
      }
    }
    heard()
  }
  const shade = (r) => r.style.setProperty('--level', ((+r.value + limit) / (2 * limit)) * 100 + '%')
  function nextName(l) {
    let n = l.sets.length + 1
    while (l.sets.some((s) => s.name === '設定 ' + n)) n++
    return '設定 ' + n
  }
  function named(how, value) {
    const l = draft.now,
      set = setOf(l),
      name = value.trim()
    if (how && !name) return
    if (how === 'rename') set.name = name
    if (how === 'new') {
      const made = { id: crypto.randomUUID(), name, gains: set.gains.slice() }
      // The one it was made from stays as it was saved.
      const before = JSON.parse(draft.was).sets.find((s) => s.id === set.id)
      if (before) set.gains = before.gains
      l.sets.push(made)
      l.use = made.id
    }
    paint()
  }
  function save() {
    const l = structuredClone(draft.now)
    if (draft.kind === 'env') kept.env = l
    else (draft.kind === 'album' ? kept.albums : kept.songs)[draft.id] = l
    localStorage.eq = JSON.stringify(kept)
    draft.was = JSON.stringify(l)
    apply()
  }
  // Unsaved changes are asked about before another target takes the page.
  function leave(then) {
    if (!dirty()) return then()
    const box = document.createElement('div')
    box.className = 'eqAsk'
    box.setAttribute('role', 'alertdialog')
    box.innerHTML = '<p>「' + layerNames[draft.kind] + '」的調整還沒儲存。</p><div class="editorActions"><button class="localImage">不儲存</button><button class="pill">儲存</button></div>'
    const [drop, keep] = box.querySelectorAll('button')
    drop.onclick = then
    keep.onclick = () => {
      save()
      then()
    }
    modal.querySelector('.eqPage').append(box)
    keep.focus()
  }
  function heard() {
    apply()
    const line = modal.querySelector('.eqNow')
    if (!line) return
    const song = draft.kind === 'song' ? songs.find((s) => s.file === draft.id) : current
    const on = song && (draft.kind !== 'album' || albumOf(song)?.id === draft.id)
    const found = inForce(on ? song : null)
    line.textContent =
      (on ? '「' + song.title + '」目前生效：' : '目前環境生效：') +
      layerNames[found.kind] + (found.kind === 'album' ? ' · ' + found.album.title : '') + ' · ' + (found.off ? '關閉' : found.set.name)
    if (draft.kind !== 'env' && (audio.paused || (draft.kind === 'song' ? current?.file !== draft.id : !on)))
      line.textContent += '。播放' + (draft.kind === 'song' ? '這首歌' : '這張專輯') + '時才聽得到調整'
  }
  // However the page goes away, what was not saved goes with it.
  function gone() {
    if (!draft || (modal.open && modal.querySelector('.eqPage'))) return
    draft = null
    apply()
  }
  new MutationObserver(gone).observe(modal, { childList: true, attributes: true, attributeFilter: ['open'] })
  return { open, wire, apply, inForce }
})()
