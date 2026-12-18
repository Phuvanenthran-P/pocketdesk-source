'use strict';
const {execFile}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
function findAdb(adbPath='adb') {
  if (adbPath !== 'adb' || process.platform !== 'win32') return adbPath;
  if (process.env.ADB_PATH && fs.existsSync(process.env.ADB_PATH)) return process.env.ADB_PATH;
  const root=process.env.LOCALAPPDATA;
  if (root) {
    const packages=path.join(root,'Microsoft','WinGet','Packages');
    try {
      const match=fs.readdirSync(packages).find(name=>name.toLowerCase().startsWith('google.platformtools_'));
      const candidate=match && path.join(packages,match,'platform-tools','adb.exe');
      if (candidate && fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return adbPath;
}
function run(adbPath='adb',args=[],timeout=5000){return new Promise((resolve,reject)=>execFile(findAdb(adbPath),args,{timeout,windowsHide:true},(error,stdout,stderr)=>{if(error) reject(Object.assign(new Error(stderr||error.message),{code:error.code})); else resolve(stdout.trim());}));}
function parseDevices(output=''){return output.split(/\r?\n/).slice(1).map(x=>x.trim()).filter(Boolean).map(x=>{const [serial,state]=x.split(/\s+/);return {serial,state};});}
async function getStatus(adbPath='adb'){try{const version=await run(adbPath,['version']);const output=await run(adbPath,['devices']);return {available:true,version,devices:parseDevices(output)};}catch(error){return {available:false,error:error.message,devices:[]};}}
module.exports={run,parseDevices,getStatus};
