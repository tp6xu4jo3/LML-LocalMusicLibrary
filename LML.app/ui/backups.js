'use strict'
// Copies of the library, and songs whose file is gone. Shared by the desktop and the phones.
const phoneCopies = typeof LML !== 'undefined'
// The iPhone keeps everything inside the app; lyrics and covers are in the library itself.
const inApp = phoneCopies && LML.platform === 'ios'
const copiesBusy = () => busy || (typeof phoneRunning !== 'undefined' && phoneRunning)
// What to try before fetching a file again.
const binFirst = phoneCopies ? '' : '音檔若還在 Windows 資源回收筒，先救回來最好。'
let libraryLost = false
function backupSettings() {
  dialog('備份與還原', '<section class="backups"><p>正在讀取備份…</p></section>', libraryLost ? '' : 'settings')
  send('backups')
}
const counts = (c) => c.songs + ' 首歌曲 · ' + c.albums + ' 張專輯 · ' + c.lists + ' 個播放清單'
const backupKinds = { manual: '手動', before: '還原前', library: '自動' }
function backupsIn(list, gone = 0) {
  const box = modal.open && modal.querySelector('.backups')
  if (!box) return
  box.innerHTML =
    (libraryLost
      ? '<p>曲庫檔案遺失或已損壞，無法讀取。' + (list.length ? '選擇一份備份還原。' : '') + (inApp ? '音檔都還在' : '音檔、歌詞與封面都還在') + (phoneCopies && !inApp ? '' : '，損壞的檔案也會保留') + '。</p>'
      : '<p>手動備份會一直保留，不需要時可以自己刪除。每天第一次開啟 LML 時也會自動備份，只留最近 3 份。備份包含歌曲資訊、下載連結、專輯、播放清單、歌詞與封面' + (inApp ? '，不包含音檔。備份存在 App 裡，刪除 LML 時會一起消失' : '的對應，不包含音檔') + '。</p>') +
    '<div class="backupList">' +
    (list
      .map((b) => '<button data-file="' + esc(b.file) + '"' + (b.damaged ? ' disabled' : '') + '><b>' + esc(b.when) + '<span' + (b.kind === 'manual' ? '' : ' class="quiet"') + '>' + backupKinds[b.kind] + '</span>' + '</b><small>' +
        (b.damaged ? '已損壞' : counts(b)) + '</small></button>')
      .join('') || '<p class="empty">還沒有備份</p>') +
    '</div>' + (gone ? '<button class="localImage goneSongs">有 ' + gone + ' 首歌的音檔不在，查看或重新下載</button>' : '') +
    '<div class="editorActions">' + (libraryLost ? '<button class="localImage fresh">建立新的曲庫</button>' : '<button class="pill now">立即備份</button>') + '</div>'
  box.querySelectorAll('[data-file]').forEach((b) => (b.onclick = () => {
    if (phoneCopies && busy) return toast('請先等候下載完成')
    box.innerHTML = '<p>正在比較…</p>'
    send('backupLook', { file: b.dataset.file })
  }))
  const now = box.querySelector('.now'),
    fresh = box.querySelector('.fresh')
  if (gone) box.querySelector('.goneSongs').onclick = missingSongs
  if (now) now.onclick = () => {
    if (phoneCopies && busy) return toast('請先等候下載完成')
    now.disabled = true
    send('backupNow')
  }
  if (fresh) fresh.onclick = () => {
    box.innerHTML = '<p>新的曲庫是空的。' + (inApp ? '音檔會留在 App 裡，備份也不會刪除。' : phoneCopies ? '音檔會留在 Music/LML/Audio，備份也不會刪除。' : '原本的檔案會保留在 Music 資料夾，備份也不會刪除。') + '</p><div class="editorActions"><button class="localImage back">返回</button><button class="pill go">建立</button></div>'
    box.querySelector('.back').onclick = backupSettings
    box.querySelector('.go').onclick = (e) => {
      e.target.disabled = true
      send('freshLibrary')
    }
  }
}
function backupLooked(file, d) {
  const box = modal.open && modal.querySelector('.backups')
  if (!box) return
  const change = (name, key) => '<tr><th>' + name + '</th><td>' + (d.was ? d.was[key] + ' → ' : '') + '<b>' + d[key] + '</b></td></tr>'
  box.innerHTML =
    '<table>' + change('歌曲', 'songs') + change('專輯', 'albums') + change('播放清單', 'lists') + '</table>' +
    (d.later ? '<p>備份之後加入的 ' + d.later + ' 首歌會保留，放在「全部歌曲」。</p>' : '') +
    (d.lost ? '<p class="warn">有 ' + d.lost + ' 首歌的音檔已不在，還原後暫時不會顯示。' + (d.again ? '其中 ' + d.again + ' 首可以在還原後重新下載。' : '') + binFirst + '</p>' : '') +
    (d.was ? '<p>還原前會先保存目前的曲庫，選錯可以再換回來。</p>' : '') +
    '<div class="editorActions"><button class="localImage back">返回</button>' + (file.startsWith('manual-') ? '<button class="localImage drop">刪除備份</button>' : '') + '<button class="pill go">還原</button></div>'
  box.querySelector('.back').onclick = backupSettings
  const drop = box.querySelector('.drop')
  if (drop) drop.onclick = () => {
    if (!drop.classList.contains('danger')) {
      drop.classList.add('danger')
      drop.textContent = '確定刪除？'
      return
    }
    box.innerHTML = '<p>正在刪除…</p>'
    send('backupDelete', { file })
  }
  box.querySelector('.go').onclick = () => {
    if (copiesBusy()) return toast('請先等候下載或同步完成')
    box.querySelectorAll('button').forEach((b) => (b.disabled = true))
    box.querySelector('.go').textContent = '正在還原…'
    send('restore', { file })
  }
}
// ---- Songs of the library whose file is gone, to be fetched again from where they came.
function missingSongs() {
  dialog('補下載歌曲', '<section class="missingSongs"><p>正在讀取…</p></section>', 'backups')
  send('missingSongs')
}
function missingSongsIn(list) {
  const box = modal.open && modal.querySelector('.missingSongs')
  if (!box) return
  if (!list.length) return (box.innerHTML = '<p>所有歌曲的音檔都在。</p>')
  const can = list.filter((t) => t.again)
  box.innerHTML =
    '<p>有 ' + list.length + ' 首歌的音檔不在，' + (can.length ? '其中 ' + can.length + ' 首可以重新下載。' : '都沒有下載連結，無法重新下載。') + '</p>' +
    '<div class="missingList">' +
    [...can, ...list.filter((t) => !t.again)]
      .map((t) => '<label' + (t.again ? '' : ' class="off"') + '><input type="checkbox" value="' + esc(t.id) + '"' + (t.again ? ' checked' : ' disabled') + '><span class="cut"><b>' + esc(t.title) + '</b><small>' +
        esc(t.artist) + (t.again ? '' : ' · 沒有下載連結') + '</small>' + (t.problem ? '<small class="warn">上次失敗：' + esc(t.problem) + '</small>' : '') + '</span></label>')
      .join('') + '</div>' +
    '<p>歌名、歌詞、封面、專輯和播放清單位置都會保留。重新下載的音檔和音質可能和原本不同。' + binFirst + '</p>' +
    '<div class="editorActions"><button class="localImage later">稍後</button>' + (can.length ? '<button class="pill go"></button>' : '') + '</div>'
  box.querySelector('.later').onclick = () => modal.close()
  const go = box.querySelector('.go')
  if (!go) return
  const picked = () => [...box.querySelectorAll('input:checked')].map((i) => i.value)
  const count = () => {
    const n = picked().length
    go.disabled = !n
    go.textContent = n ? '重新下載 ' + n + ' 首' : '重新下載'
  }
  box.querySelector('.missingList').onchange = count
  count()
  go.onclick = () => {
    if (copiesBusy()) return toast('請先等候下載或同步完成')
    const ids = picked()
    downloads()
    startProgress('正在重新下載 ' + ids.length + ' 首歌…')
    $('dialog fieldset').hidden = true
    send('refetch', { value: JSON.stringify(ids) })
  }
}
// Gone back to a copy, or begun anew.
function libraryRestored(notice, gone) {
  libraryLost = false
  modal.close()
  toast(notice)
  if (gone) missingSongs()
}
// The library could not be read when LML started.
function libraryBroken(list) {
  libraryLost = true
  if (phoneCopies) {
    footer.hidden = stage.hidden = true
    $('#tools').innerHTML = ''
    motion()
  }
  page.innerHTML = '<div class="empty siteNote"><p>無法讀取曲庫</p><button class="pill" data-a="setting" data-v="backups">還原曲庫</button></div>'
  dialog('曲庫需要還原', '<section class="backups"></section>')
  backupsIn(list)
}
