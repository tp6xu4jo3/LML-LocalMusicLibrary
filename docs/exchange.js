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
    '<section id="exchange"><p>連接一台 Android 手機，選擇 USB「傳輸檔案」。同步期間請勿編輯曲庫。</p><div class="panes"></div><p id="syncEstimate"></p><button class="pill" id="transfer">同步</button></section>',
  )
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
    const selected = new Set()
    let category = 'tracks'
    const dependencies = () => new Set([...selected].flatMap(x => x.k === 'albums' ? x.t.entries.map(e=>e.trackId) : x.k === 'playlists' ? x.t.trackIds : []))
    let included = new Set()
    const source = new Map(db.tracks.map(t=>[t.id,t]))
    const covered = x => x.k === 'tracks' && !x.old && included.has(x.t.id)
    const fields = {title:'名稱',artist:'藝人',cover:'封面',lyrics:'歌詞',entries:'專輯曲目／順序',trackIds:'播放清單曲目／順序',year:'年份',art:'封面樣式',coverAlbum:'封面來源'}
    const changeLabels = x => {
      if(!x.old) return x.conflict ? '同名項目，保留兩份' : '新增'
      const labels=Object.keys(fields).filter(k=>Object.hasOwn(x.t,k)||Object.hasOwn(x.old,k))
        .filter(k=>JSON.stringify(canonical(x.t,k))!==JSON.stringify(syncValue(x.old,k))).map(k=>fields[k])
      return labels.join('、') || '藝人封面或收錄歌曲歌詞'
    }
    const selection = () => Object.fromEntries(Object.keys(groups).map(k=>[k,[...selected].filter(x=>x.k===k&&!covered(x)).map(x=>x.t.id)]))
    const stats = () => {
      const ids=new Set([...included,...selection().tracks])
      const missing=[...ids].map(id=>source.get(id)).filter(t=>t&&!match(t))
      return {audio:missing.length,records:Object.values(selection()).flat().length}
    }
    const side={selected,selection,stats,render}
    function render() {
      included=dependencies()
      const visible=items.filter(x=>x.k===category)
      const y=box.querySelector('.diff')?.scrollTop||0
      box.innerHTML='<h3>'+(i?'手機 → 電腦':'電腦 → 手機')+'<button class="chooseNew">選取所有新增</button></h3><nav>'+
        Object.keys(groups).map(k=>'<button data-tab="'+k+'" class="'+(category===k?'chosen':'')+'">'+groups[k]+' · '+items.filter(x=>x.k===k).length+'</button>').join('')+
        '</nav><section class="diff">'+(visible.map(x=>'<details class="syncItem"><summary><button data-item="'+x.index+'" '+(covered(x)?'disabled':'')+' class="'+(selected.has(x)||covered(x)?'chosen':'')+'">'+icon(selected.has(x)||covered(x)?'check':'plus')+'<span class="cut">'+esc(x.name)+'</span><small>'+esc(covered(x)?'由專輯／清單補傳':changeLabels(x))+'</small></button></summary>'+
        (x.old?'<p>變更：'+esc(changeLabels(x))+'</p>'+(['albums','playlists'].includes(x.k)?'<p>傳送端 '+(x.t.entries||x.t.trackIds).length+' 首，接收端 '+(x.old.entries||x.old.trackIds).length+' 首</p>':'<p>選取此方向將採用傳送端資訊。</p>'):'<p>接收端缺少此項目。</p>')+'</details>').join('')||'<p>沒有相異項目</p>')+'</section>'
      box.querySelector('.diff').scrollTop=y
    }
    box.onclick = ev => {
      const b=ev.target.closest('button')
      if(!b||b.disabled)return
      ev.preventDefault()
      if(b.dataset.tab){category=b.dataset.tab;render();box.querySelector('.diff').scrollTop=0;return}
      if(b.classList.contains('chooseNew')) { for(const x of items) if(!x.old)selected.add(x) }
      if(b.dataset.item!=null){
        const x=items[+b.dataset.item]
        if(!selected.delete(x)){
          selected.add(x)
          const opposite=sides[1-i]
          for(const y of opposite.selected)if(x.k===y.k&&x.old?.id===y.t.id&&y.old?.id===x.t.id)opposite.selected.delete(y)
          opposite.render()
        }
      }
      render();updateSummary()
    }
    render()
    return side
  })
  function updateSummary(){
    const totals=sides.map(s=>s.stats())
    const audio=totals.reduce((n,t)=>n+t.audio,0), records=totals.reduce((n,t)=>n+t.records,0)
    $('#transfer').textContent='同步 · '+audio+' 個新增音源 / '+records+' 項資料'
    $('#transfer').disabled=!records
    $('#syncEstimate').textContent='容量須於裝置確認實際檔案後計算；既有音源不重複傳送。'
  }
  updateSummary()
  $('#transfer').onclick=()=>{
    const conflicts=sides.flatMap(s=>[...s.selected]).filter(x=>x.old)
    const start=()=>syncPhone('transfer',{token,outgoing:JSON.stringify(sides[0].selection()),incoming:JSON.stringify(sides[1].selection())})
    if(!conflicts.length)return start()
    const prompt=document.createElement('section')
    prompt.className='resolution'
    prompt.innerHTML='<h2>確認覆蓋接收端內容？</h2><p>'+conflicts.map(x=>esc(x.name)).join('、')+'</p><button>返回選擇</button> <button class="pill">確認更新</button>'
    $('#exchange').append(prompt)
    prompt.querySelector('button').onclick=()=>prompt.remove()
    prompt.lastElementChild.onclick=start
  }
}
