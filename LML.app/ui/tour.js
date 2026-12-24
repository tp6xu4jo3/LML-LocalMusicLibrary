'use strict'
// A walk through LML that points at the real controls. It only shows; nothing is played,
// downloaded or changed. Offered once to someone new, and always in the settings.
const tourTopics = typeof LML !== 'undefined' ? phoneTour() : [
  {
    id: 'home', name: '首頁與加入音樂',
    steps: [
      ['', '歡迎使用 LML', '你的音樂存在這台電腦，沒有網路也能聽。這裡用幾步帶你認識主要功能。'],
      ['header .get', '加入音樂', '「下載音樂」可貼上連結，一行一個；「從檔案匯入」加入電腦裡的音檔。兩者都能選擇存成單曲、專輯或播放清單。'],
      ['header .music', '音樂網站', '按一下開啟音樂網站的官方網頁，按鈕會變成 LML 標誌，再按一次回來。滑鼠移上去會列出其他網站。'],
      ['header .search', '搜尋', '搜尋自己的歌曲、專輯、藝人與播放清單。'],
      ['header .phone', '手機同步', '用 USB 線把曲庫傳到手機，或把手機上的歌傳回電腦。'],
      ['header .settings', '設定', '曲庫名稱、歌曲模式外觀、等化器、網站清單、備份與還原，以及這份導覽都在這裡。'],
    ],
  },
  {
    id: 'stage', name: '歌曲模式與播放', stage: true,
    steps: [
      ['#stage .stageArt img', '歌曲模式', '點歌曲會直接進來。點專輯圖可暫停與播放，點旁邊空白處可隱藏專輯圖。'],
      ['footer .controls', '播放控制', '由左到右是隨機播放、上一首、播放、下一首與循環。循環按一次重複整份清單，再按一次只重複這首。'],
      ['footer .bar', '進度', '拖曳可跳到歌曲的任何位置。'],
      ['footer [data-a=queue]', '播放佇列', '看接下來要播的歌，長按可拖曳調整順序。'],
      ['#stage .stageMore', '更多選項', '加入播放清單、插入下一首、編輯、等化器與音訊詳細資訊。在歌曲或專輯頁按滑鼠右鍵也會開啟同樣的選單。'],
      ['#stage [data-a=stage]', '離開歌曲模式', '回到剛才的頁面，音樂不會停。點播放列的空白處可再進來。'],
      ['header [data-a=mini]', '沉浸小窗', '縮成一條小窗。滑鼠移入會出現控制鈕，點空白處回到完整視窗。'],
      ['footer #volume', '音量', '點喇叭可靜音，旁邊拖曳調整。只影響 LML，不改變電腦音量。'],
    ],
  },
  {
    id: 'lyrics', name: '歌詞', stage: true,
    steps: [
      ['footer [data-a=lyrics]', '開啟歌詞', '歌詞會隨歌曲捲動，點一句就從那裡播放。右上角可切換全螢幕。'],
      ['footer [data-a=lyrics]', '找歌詞', '播放、下載或匯入沒有歌詞的歌時，會自動尋找並存檔。可在「設定」關閉。'],
      ['footer [data-a=lyrics]', '編輯與逐句打點', '按歌詞上方的鉛筆可輸入或匯入 TXT、LRC，再邊聽邊按碼表，記下每一句的時間。'],
    ],
  },
  {
    id: 'edit', name: '改名與整理',
    steps: [
      ['', '編輯歌曲資訊', '在歌曲的「⋯」選「編輯」，可改曲名、藝人、專輯與封面。例如把專輯 A 改成 B，這首歌就會移到 B。'],
      ['', '合併同名項目', '改成已經存在的專輯或藝人名稱，兩邊會合併在一起。只改曲名不會移動歌曲。'],
      ['', '一次整理多首', '在專輯、藝人或全部歌曲頁按勾選圖示，選好歌曲後可一起編輯、加入播放清單或刪除。'],
      ['', '等化器', '設定裡的等化器用在所有歌曲；專輯與歌曲的「⋯」也能各自調整，以歌曲的設定優先。'],
    ],
  },
]
function runTour(ids) {
  modal.close()
  $('#tour')?.remove()
  const steps = tourTopics.filter((t) => ids.includes(t.id)).flatMap((t) => t.steps.map((s) => ({ topic: t, sel: s[0], title: s[1], text: s[2] })))
  const root = document.createElement('section'),
    wasHidden = stage.hidden
  root.id = 'tour'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.innerHTML = '<div class="tourSpot"></div><div class="tourCard"><small></small><h3></h3><p></p><div class="actions"><button class="skip">結束</button><button class="prev soloFilter">上一步</button><button class="next pill">下一步</button></div></div>'
  document.body.append(root)
  const spot = root.firstChild,
    card = root.lastChild,
    [skip, prev, next] = card.querySelectorAll('button')
  let at = 0
  function place() {
    const s = steps[at],
      el = s.sel ? $(s.sel) : null,
      r = el?.getBoundingClientRect(),
      seen = r && r.width > 0 && r.height > 0
    spot.classList.toggle('none', !seen)
    const w = card.offsetWidth,
      h = card.offsetHeight
    let left = (innerWidth - w) / 2,
      top = (innerHeight - h) / 2
    if (seen) {
      Object.assign(spot.style, { left: r.left - 7 + 'px', top: r.top - 7 + 'px', width: r.width + 14 + 'px', height: r.height + 14 + 'px' })
      left = Math.max(14, Math.min(innerWidth - w - 14, r.left + r.width / 2 - w / 2))
      top = r.bottom + 22 + h < innerHeight ? r.bottom + 22 : r.top - 22 - h
      // Something tall: beside it.
      if (top < 14) {
        top = Math.max(14, (innerHeight - h) / 2)
        left = r.right + 22 + w < innerWidth ? r.right + 22 : Math.max(14, r.left - 22 - w)
      }
    }
    Object.assign(card.style, { left: left + 'px', top: top + 'px' })
  }
  function show() {
    const s = steps[at]
    stage.hidden = !(s.topic.stage && shownSong())
    stage.classList.remove('artHidden')
    card.querySelector('small').textContent = s.topic.name + ' · ' + (at + 1) + ' / ' + steps.length
    card.querySelector('h3').textContent = s.title
    card.querySelector('p').textContent = s.text
    prev.disabled = !at
    next.textContent = at === steps.length - 1 ? '完成' : '下一步'
    place()
  }
  function end() {
    root.remove()
    window.removeEventListener('resize', place)
    stage.hidden = wasHidden || !shownSong()
  }
  root.onclick = (e) => e.stopPropagation()
  root.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'ArrowRight') next.click()
    else if (e.key === 'ArrowLeft') prev.click()
    // Tab stays among these three.
    else if (e.key === 'Tab') {
      const all = [skip, prev, next].filter((b) => !b.disabled),
        n = all.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1)
      e.preventDefault()
      all[(n + all.length) % all.length].focus()
    }
  }
  skip.onclick = end
  prev.onclick = () => {
    at--
    show()
    next.focus()
  }
  next.onclick = () => {
    if (++at === steps.length) return end()
    show()
  }
  window.addEventListener('resize', place)
  show()
  next.focus()
}
function tourSettings() {
  dialog(
    '使用導覽',
    '<section class="settings"><button data-topic=""><span>完整導覽</span><small></small>' + icon('right') + '</button><h3>只看一個主題</h3>' +
      tourTopics.map((t) => '<button data-topic="' + t.id + '"><span>' + t.name + '</span><small>' + t.steps.length + ' 步</small>' + icon('right') + '</button>').join('') + '</section>',
    'settings',
  )
  modal.querySelectorAll('[data-topic]').forEach((b) => (b.onclick = () => runTour(b.dataset.topic ? [b.dataset.topic] : tourTopics.map((t) => t.id))))
}
// Once, and only to someone whose library is still empty.
function offerTour(fresh = !songs.length && !localStorage.last) {
  if (localStorage.tour) return
  localStorage.tour = fresh ? 'offered' : 'known'
  if (!fresh || modal.open) return
  dialog('第一次使用 LML？', '<section class="tourOffer"><p>花一分鐘看看怎麼加入音樂。之後隨時可從「設定」再看一次。</p><div class="editorActions"><button class="localImage later">略過</button><button class="pill look">開始導覽</button></div></section>')
  modal.querySelector('.later').onclick = () => modal.close()
  modal.querySelector('.look').onclick = () => {
    // Song mode is shown when there is a first song to show it with.
    localStorage.tour = 'stage'
    runTour(['home'])
  }
}
new MutationObserver(() => {
  if (localStorage.tour !== 'stage' || stage.hidden || !shownSong() || $('#tour')) return
  localStorage.tour = 'done'
  runTour(['stage', 'lyrics'])
}).observe(stage, { attributes: true, attributeFilter: ['hidden'] })
