'use strict';
const buttons = new Set(['left','right','middle']);
const keys = new Set(['Backspace','Delete','Enter','Escape','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','Control','Alt','Shift','Meta']);
function finite(n) { return typeof n === 'number' && Number.isFinite(n); }
function validateInput(value) { if (!value || typeof value !== 'object' || typeof value.action !== 'string') return {ok:false,error:'invalid input'}; const a=value.action; if ((a==='pointer.move' && finite(value.x) && finite(value.y)) || ((a==='pointer.down'||a==='pointer.up') && buttons.has(value.button)) || (a==='mouse.wheel' && finite(value.delta)) || ((a==='key.down'||a==='key.up') && typeof value.key==='string' && (value.key.length===1 || keys.has(value.key))) || (a==='text.type' && typeof value.text==='string' && value.text.length>0 && value.text.length<=1000)) return {ok:true}; return {ok:false,error:'invalid input payload'}; }
module.exports = { validateInput };
