'use strict'
const LML = {
  send(action,raw='{}') {window.webkit.messageHandlers.player.postMessage({action,...JSON.parse(raw)})},
  importAudio(){this.send('import')},
  visual(){},
  frame(){return ''},
  cover(name){return name?.startsWith('data:image/jpeg;base64,') ? name : null},
  update(library){
    receive(library,10,10)
    const button=document.querySelector('#tools .get')
    if(button)button.innerHTML=icon('download')+'匯入'
    focusMotion(true)
  }
}
