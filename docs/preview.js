'use strict'
// In-memory host for the same UI as the desktop app.
window.previewHost = (() => {
  let db, notify
  const art = new Map()
  const url = (path) =>
    path.startsWith('Music/Audio/')
      ? 'sample/' + encodeURIComponent(path.split('/').pop())
      : art.get(path.split('/').pop()) || design(2)
  const emit = (data) => notify({ data: structuredClone(data) })
  const show = () => emit({ library: db, missing: [] })
  // Mirrors the host's Detach: empty albums disappear and stale playlist covers are cleared.
  function remove(ids) {
    db.tracks = db.tracks.filter((t) => !ids.includes(t.id))
    db.singles = db.singles.filter((id) => !ids.includes(id))
    db.albums.forEach((a) => (a.entries = a.entries.filter((e) => !ids.includes(e.trackId))))
    db.albums = db.albums.filter((a) => a.entries.length)
    db.playlists.forEach((l) => {
      l.trackIds = l.trackIds.filter((id) => !ids.includes(id))
      if (!db.albums.some((a) => a.id === l.coverAlbum)) l.coverAlbum = null
    })
  }
  // The simulated download honours the window's pause button.
  let previewPaused = false,
    previewCancelled = false
  async function postMessage(m) {
    switch (m.cmd) {
      case 'scan': {
        if(db){show();return}
        const splash=document.createElement('section')
        splash.className='startupSplash'
        splash.innerHTML=document.querySelector('.brand').outerHTML+'<progress max="100"></progress>'
        document.body.append(splash)
        let record
        try { record = await fetch('sample/album.json').then(r=>{if(!r.ok)throw Error('載入失敗');return r.json()}) }
        finally {splash.remove()}
        const tracks = record.tracks.map((t, i) => ({ ...t, cover: 'track' + i, name: t.title }))
        // The quality badge, measured like the apps do: average bitrate from size and length.
        await Promise.all(tracks.map((t) => fetch('sample/' + t.file, { method: 'HEAD' })
          .then((r) => { const size = +r.headers.get('content-length'); if (size && t.seconds) t.quality = 'lossy/' + Math.round(size * 8 / t.seconds / 1000) })
          .catch(() => {})))
        tracks.forEach((t, i) => art.set(t.cover, design(i % 6)))
        art.set('album', design(4))
        art.set('artist', design(1))
        db = {
          tracks,
          artistCovers: { [record.artist]: 'artist' },
          singles: [],
          albums: [
            {
              id: 'lml_preview',
              title: record.title,
              artist: record.artist,
              cover: 'album',
              entries: tracks.map((t, i) => ({ trackId: t.id, number: i + 1 })),
            },
          ],
          playlists: [
            { id: 'first', title: '午後選曲', art: 3, trackIds: tracks.slice(0, 5).map((t) => t.id) },
          ],
        }
        show()
        return
      }
      case 'save':
        db.playlists = JSON.parse(m.value)
        if (m.image) {
          art.set(m.uploadId, 'data:image/jpeg;base64,' + m.image)
          db.playlists.find((x) => x.id === m.uploadId).cover = m.uploadId
        }
        break
      case 'lyrics': {
        const song = db.tracks.find((t) => t.id === m.id)
        if (m.onlyEmpty) {
          if (!song.lyrics) song.lyrics = m.value
          return
        }
        song.lyrics = m.value
        return emit({ notice: '歌詞暫存於此分頁' })
      }
      case 'music':
        // Only the apps can show a site inside LML.
        if (m.on) window.open(m.url, '_blank', 'noopener')
        return
      case 'backups':
        return emit({ backups: [], gone: 0 })
      case 'backupNow':
        return emit({ backups: [], gone: 0, notice: '網頁預覽不會備份，請使用 Windows 或 Android 版' })
      case 'audioInfo': {
        const t = db.tracks.find((t) => t.file === m.id)
        const size = +(await fetch(url('Music/Audio/' + t.file), { method: 'HEAD' }).then((r) => r.headers.get('content-length')).catch(() => 0))
        const ext = t.file.split('.').pop().toUpperCase()
        return emit({ audioInfo: m.id, info: { ext, size, seconds: t.seconds, quality: t.quality, probe: { streams: [{ codec_name: ext }] } } })
      }
      case 'stagePicture':
        // Kept until the page is left.
        return emit({ stagePicture: m.image ? URL.createObjectURL(new Blob([Uint8Array.from(atob(m.image), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })) : '' })
      case 'openLink':
        // The preview runs in a browser already: open About page links in a new tab.
        if (/^https:\/\/(github\.com|ffmpeg\.org|lrclib\.net)\//.test(m.url)) window.open(m.url, '_blank', 'noopener')
        break
      case 'pickFiles': {
        // A real file picker; nothing is read, the preview only shows the chosen names.
        const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: 'audio/*' })
        input.onchange = () => emit({ picked: [...input.files].map((f) => f.name) })
        input.click()
        return
      }
      case 'importFiles': {
        emit({ status: '模擬匯入', position: 1, total: 1, added: 0, skipped: 0 })
        await new Promise((r) => setTimeout(r, 350))
        emit({ done: true, results: [], skipped: 0, position: 1, total: 1, kind: m.kind })
        return emit({ notice: '網頁預覽不會匯入本機檔案，請使用 Windows、Android 或 iPhone 版' })
      }
      case 'sync':
        if (m.mode !== 'scan') return emit({ syncEnd: '預覽完成，沒有傳送檔案。' })
        return emit({
          exchange: {
            pc: db,
            phone: {
              tracks: [],
              albums: [],
              artistCovers: {},
              playlists: [{ id: 'local', title: '手機收藏', trackIds: [] }],
            },
          },
        })
      case 'cancelDownload':
        previewCancelled = true
        previewPaused = false
        return
      case 'pauseDownload':
        previewPaused = m.mode === 'pause'
        return emit({ downloadPaused: previewPaused })
      case 'download': {
        previewPaused = previewCancelled = false
        for (let i = 1; i <= 3; i++) {
          for (let step = 0; step <= 100; step += 25) {
            while (previewPaused) await new Promise((r) => setTimeout(r, 200))
            if (previewCancelled)
              return emit({ done: true, cancelled: true, failure: '已取消', results: [], skipped: 0, position: i, total: 3, kind: m.kind })
            emit({ status: '模擬下載 ' + step + '%', position: i, total: 3, added: i - 1, skipped: 0, percent: step })
            await new Promise((r) => setTimeout(r, 300))
          }
        }
        emit({done:true,results:[],skipped:0,position:3,total:3,kind:m.kind})
        return emit({notice:'模擬下載完成，未下載實際音檔'})
      }
      case 'mini':
        return emit({ mini: mini.hidden })
      case 'max':
        if (document.fullscreenElement) document.exitFullscreen()
        else document.documentElement.requestFullscreen().catch(() => {})
        return
      case 'min':
      case 'close':
        return emit({ notice: '預覽版請使用瀏覽器的視窗控制' })
      case 'deleteSource':
        remove([m.id])
        break
      case 'orderAlbums':
        db.albums=JSON.parse(m.ids).map(id=>db.albums.find(a=>a.id===id))
        break
      case 'editAlbum': {
        const album = db.albums.find(a => a.id === m.id)
        if (m.title) album.title = m.title
        if (m.order) album.entries = JSON.parse(m.order).map((trackId, i) => ({ trackId, number: i + 1 }))
        break
      }
      case 'deleteAlbum':
        db.albums = db.albums.filter((a) => a.id !== m.id)
        if (m.mode === 'sources') remove(JSON.parse(m.tracks))
        break
      case 'batchTracks':
        if (m.mode === 'delete') remove(JSON.parse(m.value))
        else for (const t of db.tracks) t.title = JSON.parse(m.value)[t.id] || t.title
        break
      case 'changeArtist':
        if (m.mode === 'rename') {
          for (const t of [...db.tracks, ...db.albums]) if (t.artist === m.artist) t.artist = m.name
          emit({ renamedArtist: m.artist, newName: m.name })
        } else {
          // Host semantics: "artist" only clears the name; "sources" removes the artist's sources.
          delete db.artistCovers[m.artist]
          if (m.mode === 'sources') remove(JSON.parse(m.tracks))
          else for (const t of [...db.tracks, ...db.albums]) if (t.artist === m.artist) t.artist = ''
          go('home')
        }
        break
      case 'metadata': {
        const patch = JSON.parse(m.value)
        for(const t of patch.tracks)Object.assign(db.tracks.find(x=>x.id===t.id), t, {name:t.title})
        db.albums=patch.albums
        db.singles=patch.singles
        db.artistCovers=patch.artistCovers
        if(m.jpeg){
          art.set(m.key,'data:image/jpeg;base64,'+m.jpeg)
          if(m.type==='artist')db.artistCovers[m.key]=m.key
          else db[m.type].find(t=>t.id===m.key).cover=m.key
        }
        if(m.type==='artist' && m.id!==m.key)emit({renamedArtist:m.id,newName:m.key})
        break
      }
      case 'decode':
        return emit({ notice: '瀏覽器無法播放此音檔' })
      default:
        return
    }
    show()
  }
  return { postMessage, url, addEventListener: (_, fn) => (notify = fn) }
})()
