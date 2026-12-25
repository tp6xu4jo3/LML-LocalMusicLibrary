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
// Online lyrics from LRCLIB, following LyricsTool/sources.py: a result counts only when the
// title matches and its length is within 3 seconds of the local file.
const lyricNoise = /【[^】]*】|\[[^\]]*\]|[(（][^)）]*(official|music video|m\/v|\bmv\b|lyric|audio|video|visuali[sz]er|動態歌詞|歌詞|官方|完整版|高音質|\b4k\b|\bhd\b)[^)）]*[)）]|\b(official\s+(music\s+)?video|official\s+audio|lyrics?\s+video|music\s+video|m\/v|mv)\b/gi
const lyricKey = (s) => {
  const bare = searchKey(String(s || '').replace(/\(.*?\)|（.*?）|\[.*?\]|【.*?】/g, '')).replace(/[\p{P}\p{S}_]+/gu, '')
  return bare || searchKey(s)
}
// Channel decorations only at the end, so names like "Official髭男dism" stay whole.
function cleanArtist(name) {
  let s = String(name || '').trim(), was
  do {
    was = s
    s = s.replace(/\s*-\s*topic$/i, '').replace(/\s*(official\s*(youtube\s*)?channel|official|vevo|channel|官方頻道|官方|頻道)$/i, '')
      .replace(/[\s\-–|/·]+$/, '').trim()
  } while (s !== was)
  return s || String(name || '').trim()
}
// Video titles name the artist too: "ヨルシカ - 晩餐歌", "ヨルシカ「晩餐歌」". Keep the part that is not the artist.
function dropArtist(title, artist) {
  // Also 【】 and quotes: "周杰倫【晴天】", "NewJeans (뉴진스) 'Ditto'".
  // No lookbehind anywhere in the shared files: before iOS 16.4 it keeps the whole file from loading.
  const quoted = title.match(/[「『【](.+?)[」』】]|(^|\s|\))['‘"“](.+?)['’"”](?=\s|$)/)
  if (quoted) {
    const outside = lyricKey(title.replace(quoted[0].slice((quoted[2] || '').length), ' '))
    if (!outside || (artist && lyricKey(artist).includes(outside))) title = quoted[1] || quoted[3]
  }
  const parts = title.split(/\s+[-–—|/]\s+|\s*[｜／]\s*/)
  if (parts.length > 1 && artist) {
    const rest = parts.filter((p) => lyricKey(p) !== lyricKey(artist) && !lyricKey(artist).includes(lyricKey(p)))
    if (rest.length && rest.length < parts.length) title = rest.join(' ')
  }
  // "告白氣球 Jay Chou 周杰倫": artist words at either end, only when they make up a whole name.
  if (artist) {
    const names = artist.split(/\s*[\/&、,×]\s*|\s+(?:feat\.?|ft\.?)\s+/i).filter(Boolean)
    const known = new Set(names.flatMap((n) => n.split(/\s+/)).map(lyricKey))
    const words = title.split(/\s+/)
    const whole = (cut) => names.some((n) => n.split(/\s+/).every((w) => cut.has(lyricKey(w))))
    for (const end of ['tail', 'head']) {
      const cut = new Set()
      let keep = words.length
      if (end === 'tail') while (keep > 1 && known.has(lyricKey(words[keep - 1]))) cut.add(lyricKey(words[--keep]))
      else while (words.length - cut.size > 1 && known.has(lyricKey(words[cut.size]))) cut.add(lyricKey(words[cut.size]))
      if (cut.size && whole(cut)) {
        title = end === 'tail' ? words.slice(0, keep).join(' ') : words.slice(cut.size).join(' ')
        break
      }
    }
  }
  return title
}
// The names to look a song up with: video titles carry tags like 【MV】 and sometimes the artist.
function lyricQuery(song) {
  const artist = cleanArtist(song?.artist === '本機音樂' ? '' : song?.artist)
  const title = dropArtist(String(song?.title || song?.name || '').replace(lyricNoise, ' ').replace(videoTags, ' ')
    .replace(/[\[［(（【]\s*[\]］)）】]/g, ' ').replace(/\s+/g, ' ').trim(), artist)
  return { title: title || String(song?.title || song?.name || ''), artist }
}
// The name a downloaded song keeps. Gentler than lyricQuery: a bracket goes only when it holds
// video tags, and words that name a version stay, so "(Official Live Video)" becomes "(Live)"
// while "(Acoustic ver.)" or "[feat. X]" are left alone.
const videoTag =
  'official|music\\s*video|m\\/v|\\bmv\\b|\\bpv\\b|lyrics?|audio|video|visuali[sz]er|special\\s*clip|teaser|' +
  '動態歌詞|歌詞版?|官方|公式|完整版|高音質|高畫質|高画質|中字|中文字幕|字幕|ミュージックビデオ|뮤직비디오|' +
  '\\b4k\\b|\\bhd\\b|\\bhq\\b|\\b\\d{3,4}p\\b'
const videoTags = new RegExp('【[^】]*(' + videoTag + ')[^】]*】|[\\[［][^\\]］]*(' + videoTag + ')[^\\]］]*[\\]］]|[(（][^)）]*(' + videoTag + ')[^)）]*[)）]', 'gi')
const versionWord = /\b(live|acoustic|remix|mix|edit|cover|ver\.?|version|feat\.?|ft\.?|prod\.?|inst(rumental)?|karaoke|tv\s*size|short|full|remaster(ed)?|demo|unplugged)\b|現場|現場版|翻唱|伴奏|純音樂|弾いてみた|歌ってみた/i
const tagWords = new RegExp('(' + videoTag + ')', 'gi')
// Outside brackets: tags as words, or glued to the title in CJK ("晴天官方MV").
const looseTags = [
  /\b(official\s+(live\s+)?(music\s+|performance\s+|lyrics?\s+)?video|official\s+(audio|visuali[sz]er|mv|m\/v|pv)|(lyrics?|music|performance)\s+video|special\s+clip)\b/gi,
  /(官方|公式|完整版|高畫質|高画質|中字)*\s*(\bmv\b|\bpv\b|m\/v)(?=\s|$|[-–—|｜「『/／]|[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}])/giu,
  /(^|\s)(官方|公式|中字|中文字幕|歌詞版|動態歌詞|高畫質|高画質|高音質|lyrics?(\s*歌詞)?|歌詞|4k|hd|hq|\d{3,4}p|ミュージックビデオ|뮤직비디오)(?=\s|$)/giu,
]
const fullWidth = (s) => s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
function tidyTitle(song) {
  const original = String(song?.title || song?.name || '').trim()
  const artist = cleanArtist(song?.artist === '本機音樂' ? '' : song?.artist)
  let title = fullWidth(original)
    // Trailing hashtags: "晴天 #周杰倫 #MV".
    .replace(/(\s+#[^\s#]+)+\s*$/u, '')
    .replace(videoTags, (group) => {
      const inner = group.slice(1, -1).replace(tagWords, ' ').replace(/\s+/g, ' ').trim()
      return versionWord.test(inner) ? ' ' + group[0] + inner + group[group.length - 1] + ' ' : ' '
    })
  for (const tag of looseTags) title = title.replace(tag, ' ')
  title = title.replace(/[\[［(（【]\s*[\]］)）】]/g, ' ').replace(/\s+/g, ' ').trim()
  title = dropArtist(title, artist).replace(/^[\s\-–—|｜/／]+|[\s\-–—|｜/／]+$/g, '').trim()
  return title || original
}
// After a download: tidy the new songs' names, saved like any edit. Returns whether it saved.
function tidyDownloads(ids) {
  const mobile = typeof LML !== 'undefined'
  const source = mobile ? db : catalogData
  if (!source) return false
  const next = structuredClone(source)
  const byId = new Map(next.tracks.map((t) => [t.id, t]))
  const renamed = new Map()
  for (const id of ids) {
    const t = byId.get(id)
    if (!t) continue
    const title = tidyTitle(t), artist = t.artist === '本機音樂' ? t.artist : cleanArtist(t.artist)
    if (title !== (t.title || t.name)) t.title = t.name = title
    if (artist && artist !== t.artist) {
      renamed.set(t.artist, artist)
      t.artist = artist
    }
  }
  if (next.tracks.every((t, i) => t.title === source.tracks[i].title && t.artist === source.tracks[i].artist)) return false
  for (const a of next.albums)
    if (renamed.has(a.artist) && a.entries.every((e) => byId.get(e.trackId)?.artist === renamed.get(a.artist))) a.artist = renamed.get(a.artist)
  commitMetadata(source, next, { type: 'tracks', id: ids[0], key: ids[0], quiet: true })
  return true
}
function artistTitles(artist) {
  const list = typeof LML !== 'undefined' ? [...tracks.values()] : songs
  return list.filter((t) => t.artist === artist).map((t) => t.title || t.name || '').join('')
}
function parseLrc(text) {
  const rows = []
  for (const line of String(text || '').split(/\r\n?|\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]
    const body = line.replace(/\[[^\]]*\]/g, '').trim()
    for (const [, m, s] of tags) rows.push({ ms: Math.round((+m * 60 + +s) * 1000), text: body })
  }
  rows.sort((a, b) => a.ms - b.ms)
  const keys = '作词|作曲|编曲|作詞|編曲|制作|製作|出品|混音|母带|母帶|录音|錄音|和声|和聲|吉他|贝斯|貝斯|鼓|监制|監製|企划|企劃|统筹|統籌|发行|發行|封面|词|詞|曲|OP|SP|Lyric|Compos|Produc|Arrang|Mix|Master|Record|Studio|Vocal|Guitar|Bass|Drum'
  const credit = new RegExp('^[^:：]{0,40}(' + keys + ')[^:：]{0,40}[:：]', 'i')
  const ad = /网易云|網易雲|云上工作室|本歌曲来自|流量扶持|现金激励|著作权|著作權|未经许可|未經許可|商业用途|QQ音乐|酷狗|音乐人|版权所有|版權所有/
  const kept = rows.filter((r) => r.text && !credit.test(r.text) && !ad.test(r.text))
  // Credits come as a block at the head or tail: drop any leading or trailing "label: value" run.
  const colon = /^[^:：]{1,40}[:：]/
  while (kept.length && colon.test(kept[0].text)) kept.shift()
  while (kept.length && colon.test(kept.at(-1).text)) kept.pop()
  return kept
}
// +1 per Traditional-only character, -1 per Simplified-only character.
function scriptScore(text) {
  const { fold, traditional } = variantMaps()
  let score = 0
  for (const ch of text) {
    if (traditional.has(ch)) score--
    else if (fold.has(ch)) score++
  }
  return score
}
// Simplified lyrics become Traditional when the artist's own titles are written in Traditional.
function traditionalIf(text, titles) {
  if (/[\u3040-\u30ff]/.test(text) || scriptScore(titles) <= 0 || scriptScore(text) >= 0) return text
  return toTraditional(text)
}
// { lines, match } when found, { instrumental } for an instrumental, { error } when LRCLIB could
// not be reached, {} when nothing matches.
// New downloads get lyrics from LRCLIB, one song at a time, never replacing lyrics a song has.
const autoLyricsOn = () => localStorage.getItem('autoLyrics') !== 'off'
const lyricWaiting = []
let lyricWorking = false
// What came of looking a song up, until LML closes: 'busy', or why it has none.
const lyricLooks = new Map()
const lyricLookKey = (song) => [song.file || song.id, song.title, song.artist].join('\n')
const lyricOffline = '無法連線到 LRCLIB'
const lyricOutcome = (result) => result.lines?.length ? 'found' : result.error ? lyricOffline
  : result.instrumental ? '這首是純音樂，沒有歌詞' : '找不到歌詞。歌名、藝人或長度可能和 LRCLIB 不同，MV 版本常會這樣。'
// A library song's key, and the song behind it as it is now.
const lyricId = (song) => (typeof LML !== 'undefined' ? song.id : song.file)
const lyricSong = (id) => (typeof LML !== 'undefined' ? tracks.get(id) : songs.find((s) => s.file === id))
// While a phone syncs, or a phone's own download runs, the library takes no changes.
const libraryHeld = () => (typeof LML !== 'undefined' ? busy : phoneRunning)
// A song playing without lyrics is looked up too, ahead of the rest and without a message.
const lyricQuiet = new Set()
function wantLyrics(song, wait = 1500) {
  if (!song || song.lyrics || !autoLyricsOn()) return
  const id = lyricId(song)
  setTimeout(() => {
    // A phone's songs are read anew with every change of its library.
    if (typeof LML !== 'undefined') song = current === id ? tracks.get(id) : null
    else if (song !== current) return
    if (!song || libraryHeld() || song.lyrics) return
    const look = lyricLooks.get(lyricLookKey(song))
    if (look && look !== lyricOffline) return
    const at = lyricWaiting.indexOf(id)
    if (at >= 0) lyricWaiting.splice(at, 1)
    else lyricQuiet.add(id)
    lyricWaiting.unshift(id)
    autoLyrics([])
  }, wait)
}
async function autoLyrics(ids) {
  if (!autoLyricsOn()) return
  for (const id of ids) lyricQuiet.delete(id)
  lyricWaiting.push(...ids.filter((id) => !lyricWaiting.includes(id)))
  if (lyricWorking) return
  lyricWorking = true
  let found = 0, missed = 0
  try {
    while (lyricWaiting.length) {
      const id = lyricWaiting.shift()
      const mobile = typeof LML !== 'undefined'
      const song = lyricSong(id)
      if (!song || song.lyrics) continue
      const query = lyricQuery(song), looked = lyricLookKey(song), quiet = lyricQuiet.delete(id)
      lyricLooks.set(looked, 'busy')
      const result = query.title ? await findLyrics({ ...query, seconds: song.seconds, titles: artistTitles(query.artist) }) : {}
      lyricLooks.set(looked, lyricOutcome(result))
      // A phone's download that began meanwhile is let through first.
      while (mobile && libraryHeld()) await new Promise((done) => setTimeout(done, 1000))
      const now = lyricSong(id)
      if (!result.lines?.length || !now || now.lyrics) {
        if (!result.lines?.length && !quiet) missed++
        Lyrics.looked(id)
        continue
      }
      const value = JSON.stringify(result.lines)
      if (mobile) now.lyrics = value
      else for (const t of [...songs, ...queue, ...albums.flatMap((a) => a.tracks), current]) if (t?.file === id) t.lyrics = value
      send('lyrics', { id, value, onlyEmpty: true })
      Lyrics.looked(id)
      if (!quiet) found++
    }
  } finally {
    lyricWorking = false
  }
  if (found || missed) toast(found ? '已自動找到 ' + found + ' 首歌詞' + (missed ? '，' + missed + ' 首未找到歌詞' : '') : '未找到歌詞')
}
// The phone apps block network loads in their pages, so there the app asks LRCLIB for us and
// answers with lrclibDone(); the desktop page asks directly.
const lrclibWaiting = new Map()
let lrclibCount = 0
function lrclibDone(request, status, body) {
  const done = lrclibWaiting.get(request)
  lrclibWaiting.delete(request)
  if (done) done({ status, body })
}
function lrclibRequest(path, params) {
  if (typeof LML === 'undefined')
    return (async () => {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000)
      try {
        const r = await fetch('https://lrclib.net/api/' + path + '?' + new URLSearchParams(params), { signal: stop.signal })
        return { status: r.status, body: r.ok ? await r.text() : '' }
      } finally {
        clearTimeout(timer)
      }
    })()
  return new Promise((resolve) => {
    const request = 'q' + ++lrclibCount
    const timer = setTimeout(() => lrclibDone(request, 0, ''), 25000)
    lrclibWaiting.set(request, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
    send('lrclib', { request, path, params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) })
  })
}
async function findLyrics({ title, artist = '', seconds = 0, titles = '' }) {
  const get = async (path, params) => {
    const r = await lrclibRequest(path, params)
    if (r.status === 404) return null
    if (r.status !== 200) throw new Error('LRCLIB ' + r.status)
    return JSON.parse(r.body)
  }
  const want = lyricKey(title)
  if (!want) return {}
  const finish = (lines, c) => {
    const all = lines.map((l) => l.text).join('\n')
    if (traditionalIf(all, titles) !== all) lines = lines.map((l) => ({ ms: l.ms, text: toTraditional(l.text) }))
    return { lines, match: (c.artistName ? c.artistName + ' - ' : '') + c.trackName }
  }
  try {
    const candidates = []
    if (artist && seconds >= 1) {
      const exact = await get('get', { artist_name: artist, track_name: title, duration: Math.round(seconds) })
      if (exact) candidates.push(exact)
    }
    // Timed lyrics win over plain ones, so keep looking past an exact match that has no timing.
    if (!candidates[0]?.syncedLyrics) candidates.push(...((await get('search', { q: (artist + ' ' + title).trim() })) || []))
    if (!candidates.length && artist) candidates.push(...((await get('search', { track_name: title })) || []))
    let plain = null, instrumental = false
    for (const c of candidates) {
      const name = lyricKey(c.trackName)
      if (name !== want && !name.includes(want)) continue
      if (seconds >= 1 && Math.abs((c.duration || 0) - seconds) > 3) continue
      if (c.instrumental) {
        instrumental = true
        continue
      }
      const timed = c.syncedLyrics ? parseLrc(c.syncedLyrics) : []
      if (timed.length) return finish(timed, c)
      if (!plain && c.plainLyrics) {
        const lines = c.plainLyrics.split(/\r\n?|\n/).map((s) => s.trim()).filter(Boolean).map((text) => ({ ms: null, text }))
        if (lines.length) plain = finish(lines, c)
      }
    }
    return plain || (instrumental ? { instrumental: true } : {})
  } catch {
    return { error: true }
  }
}
const Lyrics = (() => {
  const mobile = typeof LML !== 'undefined'
  const track = () => shownSong()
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
    opening = false,
    covering = null
  const id = () => (mobile ? current : track()?.file)
  function close() {
    if (mobile && full) send('focus', { on: stage.classList.contains('immersed') })
    const panel = stage.querySelector('.verses')
    if (panel && !panel.dataset.leaving) {
      panel.dataset.leaving = 'true'
      // The reverse of opening: the song page is already back under the panel as it slides away.
      stage.classList.remove('verseFull')
      stage.classList.add('leaving')
      endCovering()
      panel.animate(sliding.slice().reverse(), slide).onfinish = () => {
        if (panel.isConnected) finishClose()
      }
    } else finishClose()
  }
  // The panel is clipped to its own box as it slides, so it appears from (and goes back into)
  // its bottom edge: the progress bar on phones, the bottom of the song page on the desktop.
  const sliding = [{ transform: 'translateY(100%)', clipPath: 'inset(0 0 100% 0)' }, { transform: 'translateY(0)', clipPath: 'inset(0 0 0 0)' }]
  const slide = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260, easing:'cubic-bezier(.2,.75,.3,1)' }
  // Opening: the album art stays only above the panel's rising top edge, so the panel covers it.
  // Tracked on the art, not the panel, so a re-render mid-slide (lyrics finishing loading)
  // carries on instead of leaving the art showing.
  function endCovering() {
    covering?.art.cancel()
    covering = null
    stage.classList.remove('entering')
  }
  function coverArt(panel) {
    const art = stage.querySelector(mobile ? '.scene img' : '.stageArt')
    const a = art?.getBoundingClientRect(), p = panel.getBoundingClientRect()
    if (!slide.duration || !a?.height || !p.height) return
    // The top edge rises from the panel's bottom (p.bottom) to its top (p.top); find when it
    // reaches the art's bottom and top. Offsets share the slide's easing, so they stay in step.
    const at = (y) => Math.min(1, Math.max(0, (p.bottom - y) / p.height))
    const from = at(a.bottom), to = Math.max(at(a.top), from)
    stage.classList.add('entering')
    const anim = art.animate([
      { clipPath: 'inset(0 0 0 0)', offset: 0 },
      { clipPath: 'inset(0 0 0 0)', offset: from },
      { clipPath: 'inset(0 0 100% 0)', offset: to },
      { clipPath: 'inset(0 0 100% 0)', offset: 1 },
    ], slide)
    covering = { art: anim, panel: panel.animate(sliding, slide) }
    anim.onfinish = () => { if (covering?.art === anim) endCovering() }
  }
  function finishClose() {
    endCovering()
    active = full = false
    stage.classList.remove('sing', 'verseFull', 'leaving')
    stage.querySelector('.verses')?.remove()
    if (mobile) motion()
  }
  function toggle() {
    if (active) return close()
    if (!track()) return
    active = true
    opening = true
    render()
  }
  async function lookUp(song) {
    song.look = 'busy'
    const query = lyricQuery(song)
    const result = query.title
      ? await findLyrics({ ...query, seconds: song.seconds, titles: artistTitles(query.artist) + song.title + song.artist })
      : {}
    // The song may have changed meanwhile: these are then nobody's lyrics.
    if (track() !== song || song.lyrics) return
    song.look = lyricOutcome(result)
    if (result.lines?.length) song.lyrics = JSON.stringify(result.lines)
    refresh()
  }
  function refresh() {
    if (!active) return
    stage.querySelector('.verses')?.remove()
    render()
  }
  // A library song has been looked up while it may be on show.
  function looked(file) {
    if (id() === file) refresh()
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
    const own = track()
    let look = lyricLooks.get(lyricLookKey(own))
    if (autoLyricsOn() && !own.lyrics && !look && !libraryHeld()) {
      look = 'busy'
      wantLyrics(own, 0)
    }
    const waiting = look === 'busy'
    const panel = document.createElement('section')
    panel.className = 'verses'
    panel.innerHTML =
      '<nav>' +
      button('expand', '全螢幕歌詞') +
      button('pencil', '編輯歌詞') +
      button('collapse', '收起歌詞') +
      '</nav><article>' +
      (lines.map((l, i) => '<p' + (l.ms != null ? ' class="seekable" data-i="' + i + '"' : '') + '>' + esc(l.text) + '</p>').join('') ||
        (waiting ? '<div class="noLyrics"><p>正在找歌詞…</p></div>'
          : '<div class="noLyrics"><p>' + esc(look && look !== 'found' ? look : '尚無歌詞') + '</p><button type="button" class="pill autoFind">' + icon('search') +
            (look ? '重新找歌詞' : '找歌詞') + '</button></div>')) +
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
    // Tapping a timed line plays from it; the panel always shows the playing song.
    const shownSong = id()
    article.onclick = (e) => {
      const line = e.target.closest('p.seekable')
      if (!line || id() !== shownSong) return
      seekTo(lines[+line.dataset.i].ms)
      follow.hidden = true
      last = -2
      setTimeout(tick, 60)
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
    const [expand, pencil, x] = ['全螢幕歌詞', '編輯歌詞', '收起歌詞'].map((name) => panel.querySelector('nav [aria-label="' + name + '"]'))
    expand.onclick = () => {
      full = !full
      stage.classList.toggle('verseFull', full)
      last = -2
      if (mobile) {
        send('focus', { on: full || stage.classList.contains('immersed') })
        motion()
      }
    }
    pencil.onclick = () => editor()
    const autoFind = panel.querySelector('.autoFind')
    if (autoFind) autoFind.onclick = () => finder({
      song: own,
      seconds: length() / 1000,
      root: document.body,
      useLabel: '使用這份歌詞',
      use(lines) {
        const value = JSON.stringify(lines)
        const key = lyricId(own)
        if (mobile) (tracks.get(key) || own).lyrics = value
        else for (const t of [...songs, ...queue, ...albums.flatMap((a) => a.tracks), own]) if (t.file === key) t.lyrics = value
        send('lyrics', { id: key, value })
        looked(key)
      },
    })
    x.onclick = close
    panel.onclick = (e) => e.stopPropagation()
    // Placed last, once the panel has its final size (phones size it to the progress bar).
    if (opening) {
      opening = false
      coverArt(panel)
    } else if (covering) {
      // Re-rendered mid-slide: the new panel picks the slide up where the old one was.
      const next = panel.animate(sliding, slide)
      next.currentTime = covering.art.currentTime
      covering.panel = next
    }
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
    if (!article) return
    if (last === n) return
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
  const stamp = (ms) => time(ms / 1000) + '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0')
  // The search window: names to check, a preview, and use(lines) for the ones chosen.
  function finder({ song, seconds, root, useLabel, filled = () => false, use }) {
    const meta = lyricQuery(song)
    const panel = document.createElement('dialog')
    panel.className = 'lyricHelp lyricFind'
    panel.innerHTML = '<div class="heading"><h2>找歌詞</h2>' + button('x', '關閉') + '</div>' +
      '<p class="hint">請確認歌名和藝人正確，不正確可能找不到或找錯，可以直接修改。這裡的修改只用來搜尋，不會改歌曲資訊。</p>' +
      '<label>歌名<input class="findTitle" maxlength="160"></label><label>藝人<input class="findArtist" maxlength="160"></label>' +
      '<p class="findStatus" role="status"></p><div class="findPreview"></div>' +
      '<div class="actions"><button type="button" class="findGo pill">搜尋</button></div>'
    const [titleField, artistField] = panel.querySelectorAll('input')
    titleField.value = meta.title
    artistField.value = meta.artist
    const status = panel.querySelector('.findStatus'), preview = panel.querySelector('.findPreview'),
      actions = panel.querySelector('.actions')
    const shut = () => { panel.close(); panel.remove() }
    panel.querySelector('.heading button').onclick = shut
    panel.oncancel = e => { e.preventDefault(); shut() }
    let found = null
    async function search() {
      const title = titleField.value.trim(), artist = artistField.value.trim()
      if (!title) return (status.textContent = '請填寫歌名')
      status.textContent = '搜尋中…'
      preview.replaceChildren()
      actions.innerHTML = '<button type="button" class="findGo pill" disabled>搜尋</button>'
      const result = await findLyrics({ title, artist, seconds, titles: artistTitles(artist) })
      if (!panel.isConnected) return
      found = result.lines?.length ? result : null
      actions.innerHTML = found
        ? '<button type="button" class="findGo">重新搜尋</button><button type="button" class="findUse pill">' + useLabel + '</button>'
        : '<button type="button" class="findGo pill">重新搜尋</button>'
      if (result.error) status.textContent = '無法連線到 LRCLIB，請檢查網路後再試一次。'
      else if (result.instrumental) status.textContent = 'LRCLIB 標示這首是純音樂，沒有歌詞。'
      else if (!found) status.textContent = '找不到歌詞。可能是歌名或藝人不正確，或 LRCLIB 沒有這首歌。'
      else {
        const timed = found.lines[0].ms != null
        status.textContent = '找到「' + found.match + '」，' + (timed ? '有時間' : '沒有時間') + '，共 ' + found.lines.length + ' 句。' +
          (filled() ? '放進編輯器會取代目前的歌詞，可以按上一步復原。' : '')
        preview.innerHTML = found.lines.slice(0, 8).map(l => '<p>' + (l.ms != null ? '<span>' + stamp(l.ms) + '</span>' : '') + esc(l.text) + '</p>').join('') +
          (found.lines.length > 8 ? '<p class="more">…</p>' : '')
      }
      bind()
    }
    function bind() {
      panel.querySelector('.findGo').onclick = search
      const chosen = panel.querySelector('.findUse')
      if (chosen) chosen.onclick = () => {
        use(found.lines)
        shut()
      }
    }
    bind()
    for (const field of [titleField, artistField]) field.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) search() }
    root.append(panel)
    panel.showModal()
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
      '<nav><b>編輯歌詞</b><input hidden type="file" accept=".txt,.lrc,text/plain"><span class="lyricTools">' +
      button('undo', '上一步') +
      '<span class="nudge"><button type="button" title="全部提前 0.25 秒">−0.25s</button><button type="button" title="全部延後 0.25 秒">+0.25s</button></span>' +
      '<button type="button">清除時間</button>' + button('more', '更多') + '</span>' +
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
    const [back, earlier, later, clear, more, save, cancel] = root.querySelectorAll('nav button')
    const undo = []
    const snapshot = () => Array.from(box.children, r => ({ raw:r.children[1].value,text:r.lastChild.value }))
    const caret = () => {
      const field = document.activeElement, row = field?.parentElement
      if (row?.parentElement !== box) return null
      return { row: Array.prototype.indexOf.call(box.children, row), field: Array.prototype.indexOf.call(row.children, field), start: field.selectionStart, end: field.selectionEnd }
    }
    const syncUndo = () => { back.disabled = !undo.length }
    function remember() { undo.push({ rows: snapshot(), caret: caret() }); if (undo.length > 100) undo.shift(); syncUndo() }
    function restore() {
      const previous = undo.pop()
      syncUndo()
      if (!previous) return
      const at = previous.caret || caret()
      fill(previous.rows)
      if (!at) return
      const field = box.children[Math.min(at.row, box.children.length - 1)].children[at.field]
      field.focus()
      if (at.start != null) field.setSelectionRange(Math.min(at.start, field.value.length), Math.min(at.end, field.value.length))
    }
    back.onclick = restore
    const parseTime = raw => { const m = raw.match(/^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/); return m ? Math.round((+m[1]*60 + +m[2])*1000) : null }
    root.addEventListener('keydown',e=>{
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        restore()
      }
    })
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
    syncUndo()
    more.onclick = () => actionPopup(more, [
      ['重新找歌詞', () => findDialog()],
      ['匯入 TXT / LRC', () => file.click()],
      ['匯出 LRC', exportLrc],
      ['教學', help],
    ])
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
    function exportLrc() {
      const records=snapshot().filter(r=>r.text.trim())
      if(records.some(r=>parseTime(r.raw)==null)) return toast('匯出 LRC 前請設定每句時間')
      const blob=new Blob([records.map(r=>'['+r.raw+']'+r.text).join('\n')],{type:'text/plain;charset=utf-8'})
      if (mobile || !window.previewHost) { send('exportLyrics',{name:(song.title||song.name||'lyrics')+'.lrc',value:records.map(r=>'['+r.raw+']'+r.text).join('\n')}); return }
      const url=URL.createObjectURL(blob), link=document.createElement('a')
      link.href=url;link.download=(song.title||'lyrics')+'.lrc';link.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
    }
    function help() {
      const panel=document.createElement('dialog')
      panel.className = 'lyricHelp'
      panel.innerHTML = '<div class="heading"><h2>歌詞編輯教學</h2>' + button('x','關閉') + '</div>' +
        '<p>貼上多行文字，或從「更多」匯入 TXT／LRC、找網路歌詞。每行會成為一句歌詞。</p>' +
        '<p>拖曳進度條定位，點碼表記錄當前時間。點時間欄可以手動輸入，點文字欄只會編輯文字。</p>' +
        '<p>按 −0.25s／+0.25s 將已設定的時間全部提前或延後 0.25 秒，最早為 0 秒。按上一步或 Ctrl+Z 復原。</p>' +
        '<p>儲存前請依序設定每句的時間，或全部清除。可從「更多」匯出 LRC。</p>'
      panel.oncancel=e=>e.preventDefault();root.append(panel);panel.querySelector('button').onclick=()=>{panel.close();panel.remove()};panel.showModal()
    }
    const shift = (ms) => {
      remember()
      for (const row of box.children) {
        const at = row.children[1], v = parseTime(at.value)
        if (v != null) at.value = stamp(Math.min(songLength, Math.max(0, v + ms)))
      }
    }
    earlier.onclick = () => shift(-250)
    later.onclick = () => shift(250)
    // Looks a song up on LRCLIB with names the user has checked; the result only fills the
    // editor (undoable) and is written when the user saves.
    const findDialog = () => finder({
      song,
      seconds: songLength / 1000,
      root,
      useLabel: '放進編輯器',
      filled: () => snapshot().some(r => r.text.trim()),
      use(lines) {
        remember()
        fill(lines)
        toast('已放進編輯器，確認後按「儲存」')
      },
    })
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
    toggle, loaded, looked,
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
