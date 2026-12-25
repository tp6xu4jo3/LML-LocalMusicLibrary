'use strict'
const LML = {
  platform:'ios',
  send(action,raw='{}') {window.webkit.messageHandlers.player.postMessage({action,...JSON.parse(raw)})},
  importAudio(){
    menu('加入音樂', [
      // iPhone keeps the source's M4A, MP3, FLAC or WAV as it is; there is no converter.
      ['下載音樂',()=>this.downloads()],
      ['從檔案匯入',()=>downloads(true)]
    ])
  },
  downloads(){
    downloads()
    document.querySelector('#format').innerHTML='<option value="best">自動最佳 · 保留原格式</option>'
  },
  next:'',
  visual(on){
    if(!on)this.next=''
    this.send('visual',JSON.stringify({on:!!on}))
  },
  frame(){return this.next},
  // The music sites (MusicTab.swift). The page measures in device pixels, the app in points.
  site(on,top,id,url){this.send('site',JSON.stringify({on,top:top/devicePixelRatio,id,url}))},
  siteHole(...box){
    const [left,top,right,bottom]=box.map(n=>n/devicePixelRatio)
    this.send('siteHole',JSON.stringify({left,top,right,bottom}))
  },
  musicCover(on){this.send('musicCover',JSON.stringify({on}))},
  musicBack(){this.send('musicBack')},
  // Called by the app: only then does iOS bring the keyboard for a field that the page chose itself.
  keyboard(){
    const field=ownField
    ownField=null
    if(!field?.isConnected||modal.contains(field)!==modal.open)return
    ownClick=false
    field.blur()
    field.focus()
  },
  cover(name){return name?.startsWith('data:image/jpeg;base64,') ? name : null},
  update(library,version,gone){
    receive(library,undefined,undefined,version,gone)
    focusMotion(true)
  }
}

// The page clicks the header's buttons itself, a moment after the finger has left (mobile.js). To iOS
// that is no touch, so a field that takes the focus then, the search field, gets no keyboard.
let ownClick=false,ownField=null
document.addEventListener('click',e=>{
  ownClick=!e.isTrusted
  if(ownClick)setTimeout(()=>ownClick=false)
},true)
document.addEventListener('focusin',e=>{
  if(!ownClick||!e.target.matches('input,textarea'))return
  ownField=e.target
  LML.send('keyboard')
})
