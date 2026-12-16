'use strict'
function action(a, i, anchor) {
  if (phoneRunning) return
  if (a.startsWith('bulk')) {
    if (busy) return toast('請等待下載完成')
    return manageSelection(a, anchor)
  }
  if (a === 'selectTracks') return toggleSelection()
  if (a === 'checkAll' || a === 'checkNone') {
    checkedTracks.clear()
    if (a === 'checkAll') shown.forEach((t) => checkedTracks.add(t.file))
    syncSelection()
    return
  }
  if (
    busy &&
    [
      'erase',
      'unlink',
      'create',
      'edit',
      'add',
      'choose',
      'remove',
      'up',
      'down',
      'confirm',
      'put',
      'save',
      'apply',
    ].includes(a)
  )
    return toast('正在匯入歌曲，完成後即可編輯播放清單')
  switch (a) {
    case 'about':
      showHistory()
      break
    case 'min':
      hideMiniControls()
      send(a)
      break
    case 'mini':
      return switchMini()
    case 'close':
    case 'max':
    case 'scan':
      send(a)
      break
    case 'filterSingles':
      artistSingles = !artistSingles
      resetSelection()
      render()
      $('.soloFilter').focus({ preventScroll: true })
      break
    case 'pinMode':
      homePins.start(anchor.dataset.v)
      render()
      break
    case 'pinConfirm':
      homePins.commit()
      render()
      break
    case 'allLists':
    case 'allAlbums':
    case 'allArtists':
    case 'allSongs':
    case 'home':
    case 'album':
    case 'list':
      modal.close()
      go(a, i)
      break
    case 'quick':
      start(albums[i].tracks)
      break
    case 'row':
      start(shown, i)
      break
    case 'start':
      start(route === 'home' ? songs : shown, 0, randomStart)
      break
    case 'mix': {
      const playBtn = page.querySelector('[data-a=start]')
      if (!playBtn) break
      randomStart = !randomStart
      playBtn.querySelector('span').textContent = randomStart ? '隨機播放' : playBtn.dataset.label
      page.querySelector('[data-a=mix]').setAttribute('aria-pressed', String(randomStart))
      break
    }
    case 'remix':
      mix = shuffledCopy(songs).slice(0, 10)
      render()
      break
    case 'prev':
    case 'next':
      step(a === 'prev' ? -1 : 1)
      break
    case 'toggle':
      audio.paused ? play(false) : audio.pause()
      break
    case 'repeat':
      repeat = (repeat + 1) % 3
      sync()
      toast($('[data-a=repeat]').title)
      break
    case 'shuffle':
      shuffled = !shuffled
      if (shuffled) {
        queue = [current, ...shuffledCopy(base.filter((t) => t !== current))]
        index = 0
      } else {
        queue = base.slice()
        index = queue.indexOf(current)
      }
      sync()
      toast(shuffled ? '隨機播放' : '依序播放')
      break
    case 'queue':
      dialog('播放佇列', rows(queue, false, 'jump'))
      modal.querySelector('.active')?.scrollIntoView({ block: 'center' })
      break
    case 'jump':
      index = i
      current = queue[i]
      play()
      modal.close()
      break
    case 'mute':
      if (+vol.value) {
        vol.dataset.old = vol.value
        vol.value = 0
      } else vol.value = vol.dataset.old || 0.65
      vol.oninput()
      break
    case 'stage':
      if (current) stage.hidden = !stage.hidden
      break
    case 'create':
      editor()
      break
    case 'edit':
      editor(true)
      break
    case 'playlistUpload':
      pickCover(playlistDraft)
      break
    case 'albumArt':
      playlistDraft = {}
      updateListUpload()
      artAlbum = albums[i].id
      $$('.pick img').forEach((el) =>
        el.classList.toggle('active', el.dataset.a === 'albumArt' && +el.dataset.v === i),
      )
      break
    case 'art':
      playlistDraft = {}
      updateListUpload()
      artAlbum = ''
      art = i
      $$('.pick img').forEach((el, j) => el.classList.toggle('active', j === i))
      break
    case 'save': {
      const title = $('#name').value.trim()
      if (!title) {
        $('#name').focus()
        return
      }
      const l = editing ? lists[selected] : { files: pending.slice() }
      Object.assign(l, {
        title,
        art,
        coverAlbum: artAlbum,
        cover: playlistDraft.cover || null,
        preview: playlistDraft.preview || null,
      })
      if (!editing) lists.push(l)
      save(l.preview ? l : null)
      modal.close()
      if (!editing && !pending.length) {
        go('list', lists.length - 1)
        chooser()
      } else closeSelection()
      break
    }
    case 'delete':
      dialog(
        '刪除「' + esc(lists[selected].title) + '」？',
        '<p>音樂檔案會保留。</p><button class="pill" data-a="confirm">刪除清單</button>',
      )
      break
    case 'confirm':
      lists.splice(selected, 1)
      save()
      modal.close()
      go('home')
      break
    case 'choose':
      chooser()
      break
    case 'apply': {
      const l = lists[selected],
        checked = $$('dialog input:checked').map((el) => songs[+el.value].file)
      l.files = [
        ...l.files.filter((f) => checked.includes(f) || !songs.some((s) => s.file === f)),
        ...checked.filter((f) => !l.files.includes(f)),
      ]
      save()
      modal.close()
      render()
      break
    }
    case 'add':
      addDialog([songs[i].file])
      break
    case 'put': {
      const l = lists[i],
        newIds = pending.filter((f) => !l.files.includes(f))
      modal.close()
      if (!newIds.length) return toast('歌曲已在清單中')
      l.files.push(...newIds)
      save()
      closeSelection()
      toast('已加入「' + l.title + '」' + newIds.length + ' 首')
      break
    }
    case 'newwith':
      editor(false, pending)
      break
    case 'artist':
      modal.close()
      go('artist', artists[i].name)
      break
    case 'backArtist':
      go('artist', returnArtist)
      break
    case 'artistMore':
      options(
        selected,
        [
          ['renameArtist', '更改藝人名稱'],
          ['artistCover', '更換藝人封面'],
          ['askArtist', '刪除藝人', '', true],
        ],
        anchor,
      )
      break
    case 'renameArtist':
    case 'askArtist':
      if (busy) return toast('請等待下載完成')
      if (route === 'artist') artistDialog(selected, a === 'renameArtist')
      break
    case 'artistCover':
      coverEditor('artist', selected, selected, artists.find((a) => a.name === selected).image)
      break
    case 'songMore':
      songMenu(i, anchor)
      break
    case 'songArtist': {
      const n = artists.findIndex(x => x.name === songs[i]?.artist)
      if (n >= 0) go('artist',n)
      break
    }
    case 'songAlbum': {
      const matches = albums.filter(x => x.entries.some(e => e.trackId === songs[i]?.file))
      if (matches.length === 1) go('album',albums.indexOf(matches[0]))
      else if (matches.length) dialog('跳轉到專輯','<div class="menuItems">'+matches.map(x=>'<button data-a="album" data-v="'+albums.indexOf(x)+'">'+esc(x.title)+'</button>').join('')+'</div>')
      break
    }
    case 'songCover':
      coverEditor('song', songs[i].file, songs[i].title, songArt(songs[i]))
      break
    case 'presetCover':
      previewCover(coverDraft, design(i), i)
      break
    case 'localImage':
      pickCover(coverDraft)
      break
    case 'applyCover': {
      if (!coverDraft?.image || !modal.open) return
      const { folder, kind, index, image } = coverDraft
      const jpeg = index === -1 ? image : design(index, true)
      send('cover', { folder, kind, image: jpeg.split(',')[1] })
      coverDraft = null
      modal.close()
      break
    }
    case 'unlink':
      lists[selected].files = lists[selected].files.filter((f) => f !== songs[i].file)
      save()
      modal.close()
      render()
      break
    case 'editSong': {
      const s = songs[i]
      dialog(
        '編輯歌曲',
        '<small>歌曲名稱</small><input id="trackTitle" maxlength="160" value="' +
          esc(s.title) +
          '"><small>藝人</small><input id="trackArtist" maxlength="120" placeholder="未指定藝人" value="' +
          esc(s.artist) +
          '"><button class="pill" data-a="saveSong" data-v="' +
          i +
          '">儲存</button>',
      )
      break
    }
    case 'saveSong': {
      const title = $('#trackTitle').value.trim(),
        artist = $('#trackArtist').value.trim()
      if (!title || (!artist && songs[i].artist)) return $(title ? '#trackArtist' : '#trackTitle').focus()
      modal.close()
      send('editSong', { id: songs[i].file, title, artist })
      break
    }
    case 'askDelete':
      askDelete(i)
      break
    case 'erase': {
      const t = songs[i]
      if (!modal.open || !t || modal.dataset.deleteId !== t.file) {
        modal.close()
        return toast('歌曲資料已更新，請重新選擇')
      }
      delete modal.dataset.deleteId
      modal.close()
      if (current?.file === t.file) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        stage.hidden = true
      }
      send('deleteSource', { id: t.file })
      break
    }
    case 'askAlbum':
      if (!busy) askAlbum()
      else toast('請先等候下載完成')
      break
    case 'confirmAlbum': {
      const album = albums[selected]
      if (busy || !modal.open || route !== 'album' || !album || modal.dataset.albumId !== album.id) return
      const mode = modal.querySelector('input[name=albumMode]:checked')?.value
      if (!['album', 'sources'].includes(mode)) return
      const ids = [...new Set(album.entries.map((e) => e.trackId))]
      if (mode === 'sources' && ids.includes(current?.file)) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
        stage.hidden = true
      }
      delete modal.dataset.albumId
      modal.querySelectorAll('input,button').forEach((el) => (el.disabled = true))
      modal.querySelector('[data-a=confirmAlbum]').textContent = '正在處理…'
      send('deleteAlbum', { id: album.id, mode, tracks: JSON.stringify(ids) })
      break
    }
    case 'more':
      if (route === 'album')
        options(
          albums[selected].title,
          [
            ['renameAlbum', '更改專輯名稱'],
            ['cover', '更換專輯封面'],
            ['askAlbum', '刪除專輯', '', true],
          ],
          anchor,
        )
      else
        options(
          lists[selected].title,
          [
            ['edit', '編輯名稱與封面'],
            ['delete', '刪除播放清單', '', true],
          ],
          anchor,
        )
      break
    case 'renameAlbum': {
      if (busy || route !== 'album') break
      const album = albums[selected]
      dialog('更改專輯名稱',
        '<label>專輯名稱<input id="albumName" maxlength="160" value="' +
        esc(album.title) + '"></label><button class="pill" id="renameAlbumSave">儲存</button>')
      $('#renameAlbumSave').onclick = () => {
        const title = $('#albumName').value.trim()
        if (!title) return $('#albumName').focus()
        modal.close()
        send('editAlbum', { id: album.id, title })
      }
      $('#albumName').select()
      break
    }
    case 'cover':
      coverEditor('album', albums[selected].id, albums[selected].title, albums[selected].image)
      break
    case 'dismiss':
      modal.close()
      break
    case 'lyrics':
      if (current) {
        stage.hidden = false
        Lyrics.toggle()
      }
      break
    case 'phone':
      if (busy) return toast('請先等待下載完成')
      dialog('手機裝置','<div class="menuItems"><button data-a="syncLibrary">同步曲庫</button><button data-a="updatePhone">更新手機 App</button></div>')
      break
    case 'syncLibrary':
      syncPhone('scan')
      break
    case 'updatePhone':
      syncPhone('update')
      break
    case 'download':
      downloads()
      break
    case 'fetch':
      submitDownload()
      break
  }
}
const flyout = document.createElement('section')
flyout.className = 'menuItems flyout'
flyout.setAttribute('popover', 'manual')
flyout.setAttribute('role', 'menu')
let menuOwner = null
function closeMenu(restore = false) {
  if (!menuOwner) return
  const owner = menuOwner
  menuOwner = null
  owner.setAttribute('aria-expanded', 'false')
  if (flyout.matches(':popover-open')) flyout.hidePopover()
  flyout.remove()
  if (restore && owner.isConnected) owner.focus({ preventScroll: true })
}
function options(title, items, anchor) {
  const owner = anchor || $('[data-a="more"]')
  if (!owner) return
  if (menuOwner === owner) {
    closeMenu()
    return
  }
  closeMenu()
  menuOwner = owner
  owner.setAttribute('aria-expanded', 'true')
  flyout.setAttribute('aria-label', title)
  flyout.innerHTML = items
    .filter(Boolean)
    .map(
      ([a, label, i = '', danger = false]) =>
        '<button role="menuitem" class="' +
        (danger ? 'danger' : '') +
        '" data-a="' +
        a +
        '" data-v="' +
        i +
        '">' +
        label +
        '</button>',
    )
    .join('')
  ;(modal.open ? modal : document.body).append(flyout)
  flyout.showPopover()
  const rect = owner.getBoundingClientRect(),
    gap = 7,
    margin = 10
  const w = flyout.offsetWidth,
    h = flyout.offsetHeight
  const below = innerHeight - rect.bottom - gap - margin,
    above = rect.top - gap - margin
  const top = below >= h || below >= above ? rect.bottom + gap : rect.top - h - gap
  const left = rect.right - w >= margin ? rect.right - w : rect.left
  flyout.style.left = Math.max(margin, Math.min(left, innerWidth - w - margin)) + 'px'
  flyout.style.top = Math.max(margin, Math.min(top, innerHeight - h - margin)) + 'px'
  if (owner.matches(':focus-visible')) flyout.firstElementChild.focus({ preventScroll: true })
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!flyout.contains(e.target) && !menuOwner?.contains(e.target)) closeMenu()
  },
  true,
)
document.addEventListener(
  'scroll',
  (e) => {
    if (!flyout.contains(e.target)) closeMenu()
  },
  true,
)
window.addEventListener('resize', () => closeMenu())
window.addEventListener('blur', () => closeMenu())
modal.addEventListener('close', () => {
  if (modal.contains(flyout)) closeMenu()
})
function songMenu(i, anchor) {
  const song = songs[i]
  options(
    song.title,
    [
      ['add', '加入播放清單', i],
      ['editSong', '編輯歌名與藝人', i],
      ['songCover', '更換歌曲封面', i],
      artists.some(x=>x.name===song.artist) && ['songArtist','跳轉到藝人',i],
      albums.some(x=>x.entries.some(e=>e.trackId===song.file)) && ['songAlbum','跳轉到專輯',i],
      route === 'list' && lists[selected]?.files.includes(song.file) && ['unlink', '從這份播放清單移除', i],
      ['askDelete', '刪除音源', i, true],
    ],
    anchor,
  )
}
function sourceEffects(ids, excluded) {
  const effects = []
  for (const other of albums) {
    if (excluded.has(other)) continue
    const n = other.entries.filter((e) => ids.has(e.trackId)).length
    if (n)
      effects.push(
        '專輯《' +
          esc(other.title) +
          '》' +
          (n === other.entries.length ? '將一併移除' : '將少 ' + n + ' 首'),
      )
  }
  for (const l of lists) {
    const n = l.files.filter((f) => ids.has(f)).length
    if (n) effects.push('播放清單「' + esc(l.title) + '」將少 ' + n + ' 首')
  }
  const count = singles.filter((t) => ids.has(t.file)).length
  if (count) effects.push('單曲將少 ' + count + ' 首')
  return effects
}
function artistDialog(artist, rename) {
  const records = albums.filter((a) => a.artist === artist)
  const ids = new Set()
  for (const [id, credit] of trackCredits) if (credit === artist) ids.add(id)
  const credited = ids.size
  for (const a of records) for (const entry of a.entries) ids.add(entry.trackId)
  const guests = ids.size - credited
  const effects = sourceEffects(ids, new Set(records))
  if (guests) effects.unshift('包含專輯內另有署名的 ' + guests + ' 份音源')
  const missing = ids.size - songs.filter((s) => ids.has(s.file)).length
  const summary =
    '<p class="albumName">' +
    esc(artist) +
    ' · ' +
    records.length +
    ' 張專輯 · ' +
    credited +
    ' 首署名歌曲</p>'
  const removeLabel = records.length ? '刪除藝人、專輯及音源' : '刪除藝人及音源'
  const content = rename
    ? '<label>新藝人名稱<input id="artistName" maxlength="120" autocomplete="off"></label>' +
      '<small class="artistNote">同步更新歌曲與專輯的藝人名稱。同名藝人將合併，優先保留既有藝人封面。</small>'
    : '<label class="albumOption"><input type="radio" name="artistMode" value="artist" checked>' +
      '<span><strong>只刪除藝人</strong><small>移除藝人頁面和藝人封面，清除這位藝人的署名。保留專輯、音源和播放清單。</small></span></label>' +
      '<label class="albumOption"><input type="radio" name="artistMode" value="sources"' +
      (missing ? ' disabled' : '') +
      '>' +
      '<span><strong>' +
      removeLabel +
      '</strong><small>' +
      (missing
        ? '找不到 ' + missing + ' 份音源，請先補回檔案並重新掃描。'
        : '包含名下專輯的所有曲目和該藝人的所有歌曲（含單曲）。共 ' +
          ids.size +
          ' 份音源將移至 Windows 資源回收筒。') +
      '</small></span></label><section class="albumImpact" hidden>' +
      effects.join('<br>') +
      '</section>'
  dialog(
    rename ? '更改藝人名稱' : '刪除藝人',
    summary +
      content +
      '<div class="actions"><button data-a="dismiss">取消</button><button id="confirmArtist" class="pill' +
      (rename ? '' : ' danger') +
      '">' +
      (rename ? '儲存' : '只刪除藝人') +
      '</button></div>',
  )
  const confirm = $('#confirmArtist'),
    input = $('#artistName')
  if (rename) {
    input.value = artist
    input.select()
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        confirm.click()
      }
    }
  } else {
    for (const option of $$('input[name=artistMode]'))
      option.onchange = () => {
        const all = option.value === 'sources'
        modal.querySelector('.albumImpact').hidden = !all || !effects.length
        confirm.textContent = all ? removeLabel : '只刪除藝人'
      }
  }
  confirm.onclick = () => {
    if (busy || phoneRunning || !modal.open || route !== 'artist' || selected !== artist) return
    const mode = rename ? 'rename' : $('input[name=artistMode]:checked')?.value
    const name = input?.value.trim() || ''
    if (rename && !name) return input.focus()
    if (rename && name === artist) return modal.close()
    if (mode === 'sources' && missing) return
    if (mode === 'sources' && ids.has(current?.file)) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      stage.hidden = true
    }
    modal.querySelectorAll('input,button').forEach((el) => (el.disabled = true))
    confirm.textContent = '正在處理…'
    send('changeArtist', {
      artist,
      mode,
      name,
      albums: JSON.stringify(records.map((a) => a.id)),
      tracks: JSON.stringify([...ids]),
    })
  }
}
function askAlbum() {
  const a = albums[selected],
    ids = new Set(a.entries.map((e) => e.trackId))
  const effects = sourceEffects(ids, new Set([a]))
  const option = (mode, title, text) =>
    '<label class="albumOption"><input type="radio" name="albumMode" value="' +
    mode +
    '" ' +
    (mode === 'album' ? 'checked' : '') +
    '><span><strong>' +
    title +
    '</strong><small>' +
    text +
    '</small></span></label>'
  dialog(
    '刪除專輯',
    '<p class="albumName">《' +
      esc(a.title) +
      '》 · ' +
      ids.size +
      ' 首</p>' +
      option(
        'album',
        '只刪除專輯',
        '音源和播放清單都會保留。未收錄在其他專輯的歌曲會歸為單曲，仍可在「全部歌曲」找到。',
      ) +
      option(
        'sources',
        '連同音源一起刪除',
        '將全部 ' + ids.size + ' 份音源移至 Windows 資源回收筒，包含其他項目共用的音源。',
      ) +
      '<section class="albumImpact" hidden>' +
      effects.join('<br>') +
      '</section><div class="actions"><button data-a="dismiss">取消</button><button class="pill danger" data-a="confirmAlbum">只刪除專輯</button></div>',
  )
  modal.dataset.albumId = a.id
  modal.querySelectorAll('input[name=albumMode]').forEach(
    (el) =>
      (el.onchange = () => {
        const all = el.value === 'sources'
        modal.querySelector('.albumImpact').hidden = !all || !effects.length
        modal.querySelector('[data-a=confirmAlbum]').textContent = all
          ? '刪除專輯及 ' + ids.size + ' 份音源'
          : '只刪除專輯'
      }),
  )
}
function askDelete(i) {
  const song = songs[i],
    refs = [
      ...albums
        .filter((a) => a.tracks.some((t) => t.file === song.file))
        .map((a) => '專輯《' + esc(a.title) + '》'),
      ...lists.filter((l) => l.files.includes(song.file)).map((l) => '播放清單「' + esc(l.title) + '」'),
    ]
  modal.dataset.deleteId = song.file
  if (singles.includes(song)) refs.push('單曲')
  dialog(
    '刪除「' + esc(song.title) + '」？',
    '<p>音檔會移到 Windows 資源回收筒，並從音樂庫' +
      (refs.length ? '及以下項目' : '') +
      '移除。</p><p>' +
      refs.join('<br>') +
      '</p><div class="actions"><button data-a="dismiss">取消</button><button class="pill danger" data-a="erase" data-v="' +
      i +
      '">刪除共用音源</button></div>',
  )
}
function reorderDrag(e) {
  if (homePins.active() || choosing || e.button !== 0 || busy || modal.open || e.target.closest('.artistLink,.dots,.sub')) return
  const row = e.target.closest('.sortTracks>.row,.sortLists>.list')
  if (!row) return
  const parent = row.parentElement,
    isList = parent.classList.contains('sortLists'),
    from = +row.dataset.v
  const d = (drag = {
    row,
    parent,
    isList,
    from,
    pointer: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    active: false,
  })
  d.timer = setTimeout(() => {
    if (d !== drag || !row.isConnected) return
    d.active = true
    parent.setPointerCapture(e.pointerId)
    row.classList.add('grabbing')
    const box = row.getBoundingClientRect()
    d.offset = e.clientY - box.top
    d.ghost = row.cloneNode(true)
    d.ghost.classList.add('ghost')
    Object.assign(d.ghost.style, { width: box.width + 'px', top: box.top + 'px', left: box.left + 'px' })
    document.body.append(d.ghost)
    function move() {
      if (d !== drag) return
      const main = $('main'),
        area = main.getBoundingClientRect()
      if (d.y < area.top + 45) main.scrollTop -= 9
      else if (d.y > area.bottom - 45) main.scrollTop += 9
      d.ghost.style.top = d.y - d.offset + 'px'
      const before = [...parent.children].find((el) => {
        const b = el.getBoundingClientRect()
        return el !== row && b.top + b.height / 2 > d.y
      })
      if (row.nextElementSibling !== (before || null)) parent.insertBefore(row, before || null)
      requestAnimationFrame(move)
    }
    move()
  }, 320)
}
function finishDrag(e, cancel = false) {
  const d = drag
  if (!d || (e && e.pointerId !== d.pointer)) return
  clearTimeout(d.timer)
  drag = null
  if (!d.active) return
  blockClick = performance.now() + 300
  d.ghost.remove()
  d.row.classList.remove('grabbing')
  const to = [...d.parent.children].indexOf(d.row)
  if (!cancel && to >= 0 && to !== d.from) {
    if (d.isList) {
      lists.splice(to, 0, lists.splice(d.from, 1)[0])
      save()
    } else {
      const order = [...d.parent.children].map((el) => el.dataset.file)
      let n = 0
      if (route === 'album') {
        const album = albums[selected]
        const fullOrder = album.entries.map(e => order.includes(e.trackId) ? order[n++] : e.trackId)
        send('editAlbum', { id: album.id, order: JSON.stringify(fullOrder) })
      } else if (route === 'list') {
        const list = lists[selected]
        list.files = list.files.map((f) => (order.includes(f) ? order[n++] : f))
        save()
      }
    }
  }
  render()
}
document.addEventListener('pointerdown', reorderDrag)
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return
  if (drag.active) {
    drag.y = e.clientY
    return
  }
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) finishDrag(e, true)
})
document.addEventListener('pointerup', (e) => finishDrag(e))
document.addEventListener('pointercancel', (e) => finishDrag(e, true))
window.addEventListener('blur', () => finishDrag(null, true))
document.onclick = (e) => {
  if (e.target.closest('footer') && !e.target.closest('button,input,[data-a],a,label') && current) {
    stage.hidden = false
    return
  }
  if (performance.now() < blockClick) return
  const pin = e.target.closest('.pinCard')
  if (pin && homePins.active()) {
    if (!homePins.toggle(pin.dataset.pinId)) toast('最多釘選三個')
    render()
    return
  }
  const row = e.target.closest('#page .row[data-file]')
  if (choosing && row) {
    const id = row.dataset.file
    if (checkedTracks.has(id)) checkedTracks.delete(id)
    else checkedTracks.add(id)
    closeMenu()
    syncSelection()
    return
  }
  const el = e.target.closest('[data-a]')
  if (el && flyout.contains(el)) closeMenu()
  if (el) action(el.dataset.a, +el.dataset.v, el)
}
$('.brand').onclick = () => go('home')
$('header').onmousedown = (e) => {
  if (e.target.tagName === 'HEADER' && !e.button) send(e.detail === 2 ? 'max' : 'drag')
}
query.oninput = () => {
  resetSelection()
  stage.hidden = true
  render()
  $('main').scrollTop = 0
}
document.onkeydown = (e) => {
  if (e.target.closest('.lineEditor')) return
  if (!mini.hidden) {
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) action('toggle')
    }
    return
  }
  if (menuOwner) {
    if (e.key === 'Tab') {
      closeMenu()
      return
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const buttons = [...flyout.querySelectorAll('button')],
        i = buttons.indexOf(document.activeElement)
      buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus({
        preventScroll: true,
      })
      return
    }
    if (e.code === 'Space' || e.key === 'Enter') return
  }
  if (choosing && !modal.open && e.target.matches('.row input') && e.code === 'Space') {
    e.preventDefault()
    e.target.click()
    return
  }
  if (modal.open) {
    if (e.key === 'Enter' && $('#name')) action('save')
    return
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    query.focus()
    query.select()
  }
  if (e.code === 'Space' && e.target !== query) {
    e.preventDefault()
    if (!e.repeat) action('toggle')
  }
}
