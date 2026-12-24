'use strict'
host.addEventListener('message', onHostMessage)
let phoneRunning = false,
  lyricsAfterRefresh = null
function syncPhone(mode, params = {}) {
  if (busy || phoneRunning) return
  phoneRunning = true
  dialog('手機同步', '<p id="syncText">正在讀取裝置…</p><progress id="syncProgress"></progress>')
  send('sync', { mode, ...params })
}
// Close dialogs only through their explicit controls, including during sync.
modal.addEventListener('cancel', (e) => e.preventDefault())
function onHostMessage({ data: d }) {
  if (d.siteIcon) return siteIconKept(d.siteIcon, d.file)
  if (d.audioInfo) return audioInfoIn(d.audioInfo, d.info)
  if (typeof d.stagePicture === 'string') return stagePictureKept(d.stagePicture)
  if (d.broken) return libraryBroken(d.backups)
  if (d.backupLook) return backupLooked(d.backupLook, d.look)
  if (d.backups) {
    backupsIn(d.backups, d.gone)
    if (d.notice) toast(d.notice)
    return
  }
  if (d.restored) return libraryRestored(d.notice, d.gone)
  if (d.missingSongs) return missingSongsIn(d.missingSongs)
  if (d.revision && catalogData) catalogData.modified = d.revision
  if (d.lyricKey) return Lyrics.loaded(d.lyricKey,d.lyricText)
  if (d.miniMinimized) {
    hideMiniControls()
    return
  }
  if (d.exchange) {
    phoneRunning = false
    openExchange(d.exchange)
    return
  }
  if (d.syncText) {
    if ($('#syncText')) {
      $('#syncText').textContent = d.syncText
      $('#syncProgress').value = d.percent / 100
    }
    $('.phone span').textContent = d.percent + '%'
    return
  }
  if (d.syncEnd) {
    phoneRunning = false
    $('.phone span').textContent = '同步'
    dialog(
      '手機同步',
      '<p style="white-space:pre-line">' +
        esc(d.syncEnd) +
        '</p><button class="pill" data-a="dismiss">關閉</button>',
    )
    return
  }
  if (typeof d.mini === 'boolean') {
    document.activeElement?.blur()
    hideMiniControls()
    mini.hidden = !d.mini
    requestAnimationFrame(() => requestAnimationFrame(finishMiniSwitch))
    document.body.classList.toggle('inMini', d.mini)
    return
  }
  if (typeof d.music === 'boolean') return musicShown(d.music, d.tab)
  if (typeof d.musicReady === 'boolean') return musicReady(d.musicReady)
  if (d.musicPlaying) return sitePlaying(d.musicPlaying)
  if (d.picked) return filesPicked(d.picked)
  if (typeof d.downloadPaused === 'boolean') return downloadPausedChanged(d.downloadPaused)
  if (d.notice) return toast(d.notice)
  if (d.renamedArtist) {
    homePins.renameArtist(d.renamedArtist,d.newName)
    if (route === 'artist' && selected === d.renamedArtist) selected = d.newName
    if (returnArtist === d.renamedArtist) returnArtist = d.newName
    return
  }
  if (d.coverSaved) return toast('封面已更新')
  if (d.done) {
    // New songs: tidy their video titles first, then look up lyrics once that save is back.
    const fresh = (d.results || []).filter((r) => !r.reused).map((r) => r.id)
    if (fresh.length) setTimeout(() => {
      if (tidyDownloads(fresh)) lyricsAfterRefresh = fresh
      else autoLyrics(fresh)
    }, 0)
    const result = d.results?.[0]
    if (result) {
      if (d.kind === 'Playlists')
        go(
          'list',
          lists.findIndex((l) => l.id === result.collection),
        )
      else if (d.kind === 'Albums')
        go(
          'album',
          albums.findIndex((a) => a.id === result.collection),
        )
      else {
        go('allSongs')
        const index = shown.findIndex((t) => t.file === result.id)
        page.querySelector('.songGrid')?.children[index]?.scrollIntoView({ block: 'center' })
      }
      if (!d.failure && $('#status') && modal.open) modal.close()
    }
  }
  if (d.output) {
    if (current?.source === d.original) {
      audio.src = src(d.output)
      audio.play().catch(() => toast('音訊解碼失敗'))
    }
    return
  }
  if (d.library) {
    if (modal.open && modal.querySelector('[data-a=erase],[data-a=confirmAlbum],#confirmArtist'))
      modal.close()
    library(d)
    Eq.apply()
    offerTour()
    if (lyricsAfterRefresh) {
      const ids = lyricsAfterRefresh
      lyricsAfterRefresh = null
      setTimeout(() => autoLyrics(ids), 0)
    }
    return
  }
  if (d.error && lyricsAfterRefresh) {
    const ids = lyricsAfterRefresh
    lyricsAfterRefresh = null
    setTimeout(() => autoLyrics(ids), 0)
  }
  if (d.error) {
    phoneRunning = false
    modal.close()
    return toast(d.error)
  }
  if (d.done || d.failure) {
    busy = false
    downloadPaused = downloadCancelling = false
    batchLabel = ''
    downloadState = downloadSummary(d)
    if ($('#status') && modal.open) {
      $('dialog fieldset').hidden = false
      $('dialog fieldset').disabled = false
      modal.querySelectorAll('[data-a=fetch],[data-a=importStart]').forEach((b) => (b.hidden = b.disabled = false))
    } else
      toast(
        d.failure
          ? d.results?.length
            ? '部分歌曲未完成，請查看下載視窗'
            : '下載失敗，請查看下載視窗'
          : downloadState,
      )
  }
  if (d.status && busy) {
    batchLabel = d.total ? d.position + '/' + d.total : ''
    downloadState = progressText(d)
  }
  if ($('#status')) $('#status').textContent = pausedText(downloadState)
  const bar=$('#downloadProgressBar')
  if(bar){
    bar.hidden=!busy && !d.done && !d.failure
    // A failed download stops the bar where it was, in red, instead of running on.
    // A cancelled one stops there too, in grey.
    bar.classList.toggle('failed', !!d.failure && !d.cancelled)
    bar.classList.toggle('cancelled', !!d.cancelled)
    // The song's own percent, when yt-dlp gives one, moves the bar within its share of the batch.
    const part=d.percent>=0?Math.min(1,d.percent/100):0
    if(d.failure){if(!bar.hasAttribute('value'))bar.value=100}
    else if(d.done)bar.value=100
    else if(d.total>1)bar.value=Math.min(99,100*(Math.max(0,d.position-1)+part)/d.total)
    else if(d.percent>=0)bar.value=Math.min(99,d.percent)
    else bar.removeAttribute('value')
  }
  showPause()
  // What could not be fetched again is listed with the reason.
  if (d.refetch && d.failed && modal.open && $('#downloadProgressBar')) missingSongs()
  $('.get').classList.toggle('active', busy)
  $('.get').lastChild.textContent = batchLabel || '下載'
  $('.get').title = busy ? downloadState : '下載音樂'
}
