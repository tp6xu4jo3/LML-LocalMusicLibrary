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
  cover(name){return name?.startsWith('data:image/jpeg;base64,') ? name : null},
  update(library,version){
    receive(library,undefined,undefined,version)
    focusMotion(true)
  }
}
