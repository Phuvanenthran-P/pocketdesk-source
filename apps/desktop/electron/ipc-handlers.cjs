'use strict';
function registerIpc({ipcMain,deviceManager,scrcpyManager,captureManager,remoteInputBridge,isTrustedSender=()=>false,confirmRemoteControl=async()=>false}){
  const handle=(channel,callback)=>ipcMain.handle(channel,async(event,...args)=>{
    if(!isTrustedSender(event))throw new Error('Untrusted renderer cannot access desktop capabilities');
    return callback(event,...args);
  });
  handle('android:status',async()=>({...await deviceManager.list(),scrcpyAvailable:scrcpyManager.available,scrcpyRunning:scrcpyManager.running}));
  handle('android:start',async(_,serial)=>{const d=deviceManager.get(serial);if(!d||d.state!=='device')throw new Error('Android device is not authorized');return {pid:await scrcpyManager.start(serial)};});
  handle('android:stop',()=>{scrcpyManager.stop();return {ok:true};});
  handle('remote-control:set-enabled',async(event,enabled)=>{
    if(!enabled)return remoteInputBridge.setEnabled(false);
    if(!await confirmRemoteControl(event))return {ok:false,error:'Desktop approval is required before enabling remote control.'};
    return remoteInputBridge.setEnabled(true);
  });
  handle('remote-control:probe',()=>remoteInputBridge.probe());
  handle('remote-control:update-session',(_,session)=>remoteInputBridge.setSession(session));
  handle('remote-control:send-input',(_,input)=>remoteInputBridge.send(input));
  if(captureManager){handle('capture:list',()=>captureManager.listSources().then(s=>s.map(x=>({id:x.id,name:x.name,displayId:x.display_id}))));handle('capture:select',(_,id)=>captureManager.selectSource(id));}
}
module.exports={registerIpc};
