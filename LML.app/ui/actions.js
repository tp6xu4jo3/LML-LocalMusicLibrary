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
    case 'terms':
      keepLinks()
      showHistory('terms', 'downloadForm')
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
    case 'searchTab':
      searchCategory = anchor.dataset.v
      render()
      return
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
      start(albums[i].tracks, 0, false, albums[i])
      break
    case 'row':
      start(shown, i, false, shownAlbum())
      stage.hidden = false
      break
    case 'start':
      start(route === 'home' ? songs : shown, 0, randomStart, shownAlbum())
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
      mix = randomSelection()
      render()
      break
    case 'prev':
    case 'next':
      step(a === 'prev' ? -1 : 1)
      break
    case 'coverToggle':
      flashCover()
      return action('toggle')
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
      showQueue()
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
      if (shownSong()) stage.hidden = !stage.hidden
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
    case 'songArt':
      // A song's own cover file becomes the playlist's cover.
      playlistDraft = { cover: anchor.dataset.v, preview: null }
      artAlbum = ''
      markPlaylistCover(anchor)
      updateListUpload(true)
      break
    case 'albumArt':
      playlistDraft = {}
      updateListUpload()
      artAlbum = albums[i].id
      markPlaylistCover(anchor)
      break
    case 'art':
      playlistDraft = {}
      updateListUpload()
      artAlbum = ''
      art = i
      markPlaylistCover(anchor)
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
          ['editArtist', '編輯'],
          ['askArtist', '刪除藝人', '', true],
        ],
        anchor,
      )
      break
    case 'editArtist':
      editMetadata('artist',[selected],artists.find(a=>a.name===selected).image)
      break
    case 'askArtist':
      if (busy) return toast('請等待下載完成')
      if (route === 'artist') artistDialog(selected)
      break
    case 'songMore':
      songMenu(i, anchor)
      break
    case 'songArtist': {
      const n = artists.findIndex(x => x.name === songs[i]?.artist)
      if (n >= 0) go('artist',artists[n].name)
      break
    }
    case 'songAlbum': {
      const matches = albums.filter(x => x.entries.some(e => e.trackId === songs[i]?.file))
      if (matches.length === 1) go('album',albums.indexOf(matches[0]))
      else if (matches.length) dialog('跳轉到專輯','<div class="menuItems">'+matches.map(x=>'<button data-a="album" data-v="'+albums.indexOf(x)+'">'+esc(x.title)+'</button>').join('')+'</div>')
      break
    }
    case 'unlink':
      lists[selected].files = lists[selected].files.filter((f) => f !== songs[i].file)
      save()
      modal.close()
      render()
      break
    case 'playNext':
      playNext(songs[i])
      break
    case 'editSong':
      editMetadata('tracks',[songs[i].file],songArt(songs[i]))
      break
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
            ['editAlbum', '編輯'],
            ['albumEq', '等化器（EQ）'],
            ['askAlbum', '刪除專輯', '', true],
          ],
          anchor,
        )
      else
        options(
          lists[selected].title,
          [
            ['edit', '編輯'],
            ['delete', '刪除播放清單', '', true],
          ],
          anchor,
        )
      break
    case 'editAlbum':
      editMetadata('albums',[albums[selected].id],albums[selected].image)
      break
    case 'audioInfo':
      showAudio(songs[i])
      break
    case 'songEq':
      Eq.open('song', songs[i])
      break
    case 'albumEq':
      Eq.open('album', null, albums[selected])
      break
    case 'dismiss':
      modal.close()
      break
    case 'lyrics':
      if (shownSong()) {
        stage.hidden = false
        Lyrics.toggle()
      }
      break
    case 'phone':
      if (busy) return toast('請先等待下載完成')
      dialog('手機裝置','<div class="menuItems"><button data-a="syncLibrary">同步曲庫</button><button data-a="updatePhone">更新手機 App</button></div>')
      break
    case 'music':
      sitePop()?.remove()
      switchMusic()
      break
    case 'settings':
      showSettings()
      break
    case 'setting':
      settingsPages[anchor.dataset.v]()
      break
    case 'syncLibrary':
      syncPhone('scan')
      break
    case 'updatePhone':
      syncPhone('update')
      break
    case 'download':
      // Same choices as the phones: download from a link, or add files from this computer.
      if (anchor) actionPopup(anchor, [['下載音樂', downloads], ['從檔案匯入', () => downloads(true)]])
      else downloads()
      break
    case 'downloadForm':
      downloads()
      break
    case 'fetch':
      submitDownload()
      break
    case 'pickFiles':
      send('pickFiles')
      break
    case 'importStart':
      submitImport()
      break
    case 'pauseDownload':
      togglePause()
      break
    case 'cancelDownload':
      cancelDownload()
      break
  }
}
// The album whose page these songs are being started from.
const shownAlbum = () => (route === 'album' && !query.value.trim() ? albums[selected] : null)
function options(title, items, anchor) {
  actionPopup(anchor, items.filter(Boolean).map(([key,name,value='',danger]) =>
    [name, () => action(key, +value, anchor), danger]))
}
function songMenu(i, anchor, jump = true) {
  const song = songs[i]
  options(
    song.title,
    [
      ['add', '加入播放清單', i],
      ['playNext', '插入下一首播放', i],
      ['editSong', '編輯', i],
      ['songEq', '等化器（EQ）', i],
      ['audioInfo', '音訊詳細資訊', i],
      jump && artists.some(x=>x.name===song.artist) && ['songArtist','跳轉到藝人',i],
      jump && albums.some(x=>x.entries.some(e=>e.trackId===song.file)) && ['songAlbum','跳轉到專輯',i],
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
function artistDialog(artist) {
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
  const content = '<label class="albumOption"><input type="radio" name="artistMode" value="artist" checked>' +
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
    '刪除藝人',
    summary +
      content +
      '<div class="actions"><button data-a="dismiss">取消</button><button id="confirmArtist" class="pill' +
      ' danger' +
      '">' +
      '只刪除藝人' +
      '</button></div>',
  )
  const confirm = $('#confirmArtist')
    for (const option of $$('input[name=artistMode]'))
      option.onchange = () => {
        const all = option.value === 'sources'
        modal.querySelector('.albumImpact').hidden = !all || !effects.length
        confirm.textContent = all ? removeLabel : '只刪除藝人'
      }
  confirm.onclick = () => {
    if (busy || phoneRunning || !modal.open || route !== 'artist' || selected !== artist) return
    const mode = $('input[name=artistMode]:checked')?.value
    const name = ''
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
  const row = e.target.closest(sortableRows)
  if (!row) return
  const parent = row.parentElement,
    isList = parent.matches('.sortLists,.homeLists'),
    from = [...parent.children].indexOf(row)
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
    d.left = d.x - box.left
    d.offset = e.clientY - box.top
    d.ghost = row.cloneNode(true)
    d.ghost.classList.add('ghost')
    Object.assign(d.ghost.style, { width: box.width + 'px', top: box.top + 'px', left: box.left + 'px' })
    document.body.append(d.ghost)
    function move() {
      if (d !== drag) return
      moveSortingItem(d, $('main'))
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
    if (d.row.classList.contains('album')) {
      const ordered=orderedCards(d,albums,'albums',v=>albums[+v])
      send('orderAlbums',{ids:JSON.stringify(ordered.map(a=>a.id).reverse())})
    } else if (d.isList) {
      lists=orderedCards(d,lists,'playlists',v=>lists[+v])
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
    drag.x = e.clientX
    drag.y = e.clientY
    return
  }
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) finishDrag(e, true)
})
document.addEventListener('pointerup', (e) => finishDrag(e))
document.addEventListener('pointercancel', (e) => finishDrag(e, true))
window.addEventListener('blur', () => finishDrag(null, true))
let pressed = { at: 0, x: 0, y: 0 }
document.addEventListener('pointerdown', (e) => (pressed = { at: e.timeStamp, x: e.clientX, y: e.clientY }), true)
// The "⋯" button that belongs to what was right-clicked.
function moreButton(el) {
  if (el.closest('.lineEditor,.actionPopup,.verses nav')) return null
  const row = el.closest('.row[data-file]')
  if (row) {
    if (!choosing || !row.closest('#page')) return row.querySelector('[data-a=songMore]')
    return checkedTracks.has(row.dataset.file) ? $('.selectionTools [data-a=bulk]') : null
  }
  if (el.closest('dialog')) return null
  const box = el.closest('.artistHero,.detail,.selectionTools,#stage')
  return box && box.querySelector('[data-a=artistMore],[data-a=more],[data-a=bulk],[data-a=songMore]')
}
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input,textarea')) return
  e.preventDefault()
  if (!mini.hidden || drag?.active) return
  const button = moreButton(e.target)
  if (!button || button.disabled) return
  action(button.dataset.a, +button.dataset.v, { at: { x: e.clientX, y: e.clientY }, from: button, dataset: button.dataset })
})
document.onclick = (e) => {
  if (e.target.closest('footer') && !e.target.closest('button,input,[data-a],a,label') && shownSong()) {
    stage.hidden = !stage.hidden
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
    syncSelection()
    return
  }
  const el = e.target.closest('[data-a]')
  // On the cover only a plain click counts, not a drag or a long press.
  if (el?.dataset.a === 'coverToggle' && (e.timeStamp - pressed.at > 500 || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 7)) return
  if (!el && stage.contains(e.target) && !e.target.closest('img,button,.verses')) stage.classList.toggle('artHidden')
  if (el) afterPress(el, () => action(el.dataset.a, +el.dataset.v, el))
}
// ---- The buttons of the header and of its list of sites always show their press in full, however
// short the click is, and before what it does covers or hides them.
const pressIn = 80,
  pressOut = 150
let press = null
document.addEventListener(
  'pointerdown',
  (e) => {
    const button = !e.button && e.target.closest('header button,.sitePopup button')
    if (!button) return
    endPress()
    // As many pixels on the small round buttons as on the wide ones, or it could not be seen there.
    const small = 'scale(' + (1 - 3.4 / button.offsetWidth) + ')'
    press = { button, small, at: performance.now(), held: button.animate({ transform: small }, { duration: pressIn, easing: 'ease-out', fill: 'forwards' }) }
  },
  true,
)
const pressLeft = (button) => (press?.button === button ? Math.max(0, press.at + pressIn - performance.now()) : 0)
function afterPress(button, run) {
  const wait = pressLeft(button)
  if (wait) setTimeout(run, wait)
  else run()
}
function endPress() {
  if (!press || press.ended) return
  const { button, small, held } = press
  press.ended = true
  setTimeout(() => {
    button.animate([{ transform: small }, {}], { duration: pressOut, easing: 'ease-out' })
    held.cancel()
  }, pressLeft(button))
}
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, endPress, true)
window.addEventListener('blur', endPress)
$('.brand').onclick = () => go('home')
$('header').onmousedown = (e) => {
  if (e.target.tagName === 'HEADER' && !e.button) send(e.detail === 2 ? 'max' : 'drag')
}
query.oninput = () => {
  searchCategory = "songs"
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
