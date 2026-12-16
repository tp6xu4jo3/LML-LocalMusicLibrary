'use strict'
// Compare logical fields, not serializer-specific property order or empty defaults.
function syncValue(t, attr) {
  if (attr === 'entries') return (t.entries || []).map(e => ({ trackId: e.trackId, number: Number(e.number) }))
  if (attr === 'trackIds') return t.trackIds || []
  if (attr === 'year' || attr === 'art') return Number(t[attr] || 0)
  return t[attr] == null || t[attr] === '' ? null : t[attr]
}
function openExchange({ pc, phone, token }) {
  const groups = { tracks: '歌曲', albums: '專輯', playlists: '播放清單' }
  dialog(
    '手機同步',
    '<section id="exchange"><p>連接一台 Android 手機，選擇 USB「傳輸檔案」。同步期間請勿編輯曲庫。<button id="apk">更新手機 App ↗</button></p><div class="panes"></div><button class="pill" id="transfer">同步</button></section>',
  )
  $('#apk').onclick = () => syncPhone('update')
  const sides = [pc, phone].map((db, i) => {
    const other = i ? pc : phone
    const byId = new Map(other.tracks.map((t) => [t.id, t]))
    const byHash = new Map(other.tracks.filter((t) => t.hash).map((t) => [t.hash, t]))
    const match = (t) => byId.get(t.id) || (t.hash ? byHash.get(t.hash) : undefined)
    const keys = new Map(db.tracks.map((t) => [t.id, match(t)?.id || t.id]))
    const canonical = (t, attr) => {
      if (attr === 'entries')
        return t.entries.map((e) => ({ trackId: keys.get(e.trackId) || e.trackId, number: Number(e.number) }))
      if (attr === 'trackIds') return t.trackIds.map((id) => keys.get(id) || id)
      return syncValue(t, attr)
    }
    const lyricChanges = new Set(
      db.tracks
        .filter((t) => {
          const old = match(t)
          return old && t.lyrics && t.lyrics !== old.lyrics && (!old.lyrics || db.modified > other.modified)
        })
        .map((t) => t.id),
    )
    const items = Object.keys(groups).flatMap((k) =>
      db[k]
        .slice()
        .reverse()
        .flatMap((t) => {
          let old = k === 'tracks' ? match(t) : other[k].find((x) => x.id === t.id)
          const attrs =
            k === 'tracks'
              ? ['title', 'artist', 'cover', 'lyrics']
              : k === 'albums'
                ? ['title', 'artist', 'cover', 'entries', 'year']
                : ['title', 'cover', 'art', 'coverAlbum', 'trackIds']
          if (
            !old &&
            k !== 'tracks' &&
            other[k].some((x) =>
              attrs.every((a) => JSON.stringify(canonical(t, a)) === JSON.stringify(syncValue(x, a))),
            )
          )
            return []
          if (
            old &&
            !(k === 'albums' && t.entries.some((e) => lyricChanges.has(e.trackId))) &&
            !(k === 'playlists' && t.trackIds.some((id) => lyricChanges.has(id))) &&
            attrs.every((a) => JSON.stringify(canonical(t, a)) === JSON.stringify(syncValue(old, a))) &&
            (k !== 'tracks' || (db.artistCovers?.[t.artist] || null) === (other.artistCovers?.[t.artist] || null))
          )
            return []
          return [
            {
              k,
              t,
              old,
              name: t.title || t.name,
              conflict: !!old || other[k].some((x) => x.title === t.title),
            },
          ]
        }),
    )
    items.forEach((x, index) => { x.index = index })
    const box = document.createElement('section')
    $('.panes').append(box)
    const selected = new Set(),
      queued = new Set()
    let category = 'tracks'
    const included = new Set()
    function refreshIncluded() {
      included.clear()
      for (const {k,t} of queued) {
        if (k === 'albums') t.entries.forEach(e => included.add(e.trackId))
        if (k === 'playlists') t.trackIds.forEach(id => included.add(id))
      }
      for (const x of items) if (covered(x)) {
        selected.delete(x)
        queued.delete(x)
      }
    }
    const covered = x => x.k === 'tracks' && !x.old && included.has(x.t.id)
    const side = {
      queued,
      selection: () =>
        Object.fromEntries(
          Object.keys(groups).map((k) => [k, [...queued].filter((x) => x.k === k).map((x) => x.t.id)]),
        ),
    }
    const rows = (list, q) =>
      list
        .map(
          (x) =>
            '<button ' + (covered(x) ? 'disabled ' : '') + 'data-item="' +
            x.index +
            '" class="' +
            (selected.has(x) ? 'chosen' : '') +
            '"><span class="cut">' +
            esc(x.name) +
            '</span><small>' +
            esc(covered(x) ? '已在佇列' : x.conflict ? (x.old ? '內容不同' : '同名 · 保留兩份') : x.t.artist || groups[x.k]) +
            '</small>' +
            icon(q ? 'x' : covered(x) || selected.has(x) ? 'check' : 'plus') +
            '</button>',
        )
        .join('')
    function render() {
      refreshIncluded()
      const available = items.filter((x) => x.k === category && !queued.has(x))
      box.innerHTML =
        '<h3>' +
        (i ? '手機' : '電腦') +
        '<button class="chooseNew" title="跨分類選取所有新增項目">全選</button></h3><nav>' +
        Object.keys(groups)
          .map(
            (k) =>
              '<button data-tab="' +
              k +
              '" class="' +
              (category === k ? 'chosen' : '') +
              '">' +
              groups[k] +
              '</button>',
          )
          .join('') +
        '</nav><section class="diff">' +
        (rows(available, false) || '<p>沒有相異項目</p>') +
        '</section><button class="enqueue" ' +
        (!selected.size ? 'disabled' : '') +
        '>加入佇列 ↓　' +
        selected.size +
        '</button><b>傳送至' +
        (i ? '電腦' : '手機') +
        ' · ' +
        queued.size +
        '</b><section class="waiting">' +
        rows([...queued], true) +
        '</section>'
    }
    box.onclick = (e) => {
      const b = e.target.closest('button')
      if (!b || b.disabled) return
      if (b.classList.contains('chooseNew')) {
        for (const x of items) if (!x.old && !queued.has(x) && !covered(x)) selected.add(x)
        return render()
      }
      const y = box.querySelector('.diff').scrollTop
      if (b.dataset.tab) {
        category = b.dataset.tab
        render()
        return
      }
      if (b.classList.contains('enqueue')) {
        for (const x of selected) queued.add(x)
        selected.clear()
        render()
        const wait = box.querySelector('.waiting')
        wait.scrollTop = wait.scrollHeight
        wait.animate([{ transform: 'translateY(-40px)', opacity: 0.2 }, {}], { duration: 320 })
      } else {
        const x = items[+b.dataset.item]
        if (!queued.delete(x) && !selected.delete(x)) selected.add(x)
        render()
      }
      box.querySelector('.diff').scrollTop = y
    }
    render()
    return side
  })
  $('#transfer').onclick = () => {
    const all = sides.flatMap((s) => [...s.queued])
    if (!all.length) return toast('請先將項目加入佇列')
    if ([...sides[0].queued].some((x) => [...sides[1].queued].some((y) => x.k === y.k && x.old === y.t)))
      return toast('相同項目只能選擇一個傳送方向')
    const start = () =>
      syncPhone('transfer', {
        token,
        outgoing: JSON.stringify(sides[0].selection()),
        incoming: JSON.stringify(sides[1].selection()),
      })
    const conflicts = all.filter((x) => x.old)
    if (!conflicts.length) return start()
    const area = $('#exchange')
    const prompt = document.createElement('section')
    prompt.className = 'resolution'
    prompt.innerHTML =
      '<h2>以傳送端內容更新接收端？</h2><p>' +
      conflicts.map((x) => esc(x.name)).join('、') +
      '</p><button>返回選擇</button> <button class="pill">確認更新</button>'
    area.append(prompt)
    prompt.querySelector('button').onclick = () => prompt.remove()
    prompt.lastElementChild.onclick = start
  }
}
