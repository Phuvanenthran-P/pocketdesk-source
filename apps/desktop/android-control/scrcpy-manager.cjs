'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const pathModule=require('node:path');
function resolveScrcpy(command='scrcpy') {
  if (command !== 'scrcpy' || process.platform !== 'win32') return command;
  if (process.env.SCRCPY_PATH && fs.existsSync(process.env.SCRCPY_PATH)) return process.env.SCRCPY_PATH;
  const root=process.env.LOCALAPPDATA;
  if (root) {
    const packages=pathModule.join(root,'Microsoft','WinGet','Packages');
    try {
      const match=fs.readdirSync(packages).find(name=>name.toLowerCase().startsWith('genymobile.scrcpy_'));
      const packageRoot=match && pathModule.join(packages,match);
      const direct=packageRoot && pathModule.join(packageRoot,'scrcpy.exe');
      if (direct && fs.existsSync(direct)) return direct;
      if (packageRoot) {
        const nested=fs.readdirSync(packageRoot,{withFileTypes:true}).find(entry=>entry.isDirectory() && fs.existsSync(pathModule.join(packageRoot,entry.name,'scrcpy.exe')));
        if (nested) return pathModule.join(packageRoot,nested.name,'scrcpy.exe');
      }
    } catch {}
  }
  return command;
}
class ScrcpyManager {
  constructor(command='scrcpy'){this.path=resolveScrcpy(command);this.child=null;this.lastError=null;}
  start(serial,args=[]){
    if(this.child) return Promise.reject(new Error('scrcpy is already running'));
    this.lastError=null;
    return new Promise((resolve,reject)=>{
      const child=spawn(this.path,['-s',serial,...args],{windowsHide:false,stdio:'ignore'});
      this.child=child;
      let settled=false;
      child.once('spawn',()=>{settled=true;resolve(child.pid);});
      child.once('error',(error)=>{this.lastError=error;this.child=null;if(!settled)reject(new Error(`Unable to start scrcpy: ${error.message}`));});
      child.once('exit',()=>{if(this.child===child)this.child=null;});
    });
  }
  stop(){if(this.child){this.child.kill();this.child=null;}}
  get running(){return !!this.child;}
  get available(){return this.path !== 'scrcpy' || fs.existsSync(this.path);}
}
module.exports={ScrcpyManager};
