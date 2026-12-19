'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const capture={list:()=>ipcRenderer.invoke('capture:list'),select:(id)=>ipcRenderer.invoke('capture:select',id)};
contextBridge.exposeInMainWorld('laptopMirror',{android:{status:()=>ipcRenderer.invoke('android:status'),start:(serial)=>ipcRenderer.invoke('android:start',serial),stop:()=>ipcRenderer.invoke('android:stop')},capture});
contextBridge.exposeInMainWorld('laptopScreenMirrorHost',{getRuntimeVersion:()=>Promise.resolve('1.0.0'),listCaptureSources:capture.list,selectCaptureSource:capture.select,setRemoteControlEnabled:(enabled)=>ipcRenderer.invoke('remote-control:set-enabled',Boolean(enabled)),probeRemoteInput:()=>ipcRenderer.invoke('remote-control:probe'),updateRemoteInputSession:(session)=>ipcRenderer.invoke('remote-control:update-session',session),sendRemoteInput:(input)=>ipcRenderer.invoke('remote-control:send-input',JSON.parse(input))});
