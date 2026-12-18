'use strict';
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const crypto=require('node:crypto');
const path=require('node:path');
const fs=require('node:fs');

class RemoteInputBridge {
  constructor(command=path.join(__dirname,'../../..','native','windows-input','bin','Debug','net8.0-windows','RemoteInputBridge.exe')) {
    this.command=command; this.child=null; this.reader=null; this.queue=[]; this.session={};
  }
  setSession(session={}) { this.session={...this.session,...session}; if (!this.allowed) this.stop(); return {ok:true}; }
  setEnabled(enabled) {
    const requested = Boolean(enabled);
    if (requested && !fs.existsSync(this.command)) {
      this.session.enabled = false;
      return { ok: false, error: `Windows input bridge was not found: ${this.command}` };
    }
    this.session.enabled = requested;
    if (!requested) this.release();
    return { ok: this.session.enabled };
  }
  get allowed() { return Boolean(this.session.enabled&&this.session.authorized&&this.session.connected&&this.session.streaming&&this.session.capturing); }
  normalizeInput(input) {
    if (!input || input.version !== 1 || typeof input.type !== 'string') throw new Error('Invalid remote input payload');
    if (input.type === 'pointer-move' && Number.isFinite(input.x) && Number.isFinite(input.y) && input.x >= 0 && input.x <= 1 && input.y >= 0 && input.y <= 1) return {action:'pointer.move',x:input.x,y:input.y};
    if (input.type === 'pointer-button' && (input.button === 'left' || input.button === 'right') && typeof input.pressed === 'boolean') return {action:input.pressed?'pointer.down':'pointer.up',button:input.button};
    if (input.type === 'wheel' && Number.isFinite(input.delta) && Math.abs(input.delta) <= 1200) return {action:'mouse.wheel',delta:Math.trunc(input.delta)};
    if ((input.type === 'key-down' || input.type === 'key-up') && typeof input.key === 'string' && (input.key.length === 1 || ['Backspace','Delete','Enter','Tab','Escape','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','Control','Alt','Shift','Meta'].includes(input.key))) return {action:input.type === 'key-down' ? 'key.down' : 'key.up',key:input.key};
    if (input.type === 'text-input' && typeof input.text === 'string' && input.text.length > 0 && input.text.length <= 1000) return {action:'text.type',text:input.text};
    throw new Error('Invalid remote input payload');
  }
  ensureStarted() {
    if (this.child) return;
    this.child=spawn(this.command,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    this.reader=readline.createInterface({input:this.child.stdout});
    this.reader.on('line',line=>{const item=this.queue.shift(); if(!item)return;try{const result=JSON.parse(line);result?.ok?item.resolve(result):item.reject(new Error(result?.error||'Native input rejected'));}catch(error){item.reject(error);}});
    const clear=()=>{for(const item of this.queue.splice(0))item.reject(new Error('Native input bridge stopped'));this.child=null;this.reader?.close();this.reader=null;};
    this.child.once('exit',clear); this.child.once('error',clear);
    this.child.stdin.write(JSON.stringify({action:'authorize',token:crypto.randomBytes(24).toString('hex')})+'\n');
  }
  send(input) {
    if (!this.allowed) return Promise.reject(new Error('Remote input is not authorized or active'));
    let command; try { command=this.normalizeInput(input); } catch(error) { return Promise.reject(error); }
    this.ensureStarted();
    return new Promise((resolve,reject)=>{this.queue.push({resolve,reject});this.child.stdin.write(JSON.stringify(command)+'\n');});
  }
  release(){if(this.child) {this.child.stdin.write(JSON.stringify({action:'release-all'})+'\n');} }
  stop(){if(this.child){try{this.release();this.child.kill();}catch{}this.child=null;}this.reader?.close();this.reader=null;}
}
module.exports={RemoteInputBridge};
