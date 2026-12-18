'use strict';
function validateSignal(value) { if(!value||typeof value!=='object'||!['offer','answer','ice'].includes(value.kind)||!value.data||typeof value.data!=='object')return false;if(value.kind==='ice')return typeof value.data.candidate==='string'&&value.data.candidate.length>0;return (value.data.type===value.kind||value.data.type==null)&&typeof value.data.sdp==='string'&&value.data.sdp.length>0; }
module.exports = { validateSignal };
