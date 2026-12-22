'use strict'
const LML = {
  platform:'ios',
  send(action,raw='{}') {window.webkit.messageHandlers.player.postMessage({action,...JSON.parse(raw)})},
  importAudio(){
    menu('加入音樂', [
      // iPhone keeps the source's M4A, MP3, FLAC or WAV as it is; there is no converter.
      ['下載音樂',()=>{downloads();document.querySelector('#format').innerHTML='<option value="best">自動最佳 · 保留原格式</option>'}],
      ['從檔案匯入',()=>downloads(true)]
    ])
  },
  next:'',
  visual(on){
    if(!on)this.next=''
    this.send('visual',JSON.stringify({on:!!on}))
  },
  frame(){return this.next},
  // The YouTube Music tab (MusicTab.swift). The page measures in device pixels, the app in points.
  music(on,top){this.send('music',JSON.stringify({on,top:top/devicePixelRatio}))},
  musicCover(on){this.send('musicCover',JSON.stringify({on}))},
  musicBack(){this.send('musicBack')},
  cover(name){return name?.startsWith('data:image/jpeg;base64,') ? name : null},
  update(library,version){
    receive(library,undefined,undefined,version)
    const button=document.querySelector('#tools .get')
    if(button)button.innerHTML=icon('download')+'下載'
    focusMotion(true)
  }
}
