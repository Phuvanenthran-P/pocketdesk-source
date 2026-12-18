'use strict';
const {validateInput}=require('../../../shared/protocol/input-schema');const {validateSignal}=require('../../../shared/protocol/signaling-schema');
function route(ws,message,context){if(!message||typeof message.type!=='string')return ws.close(1003,'invalid message');if(message.type==='input'&&!validateInput(message.payload).ok)return ws.close(1008,'invalid input');if(message.type==='input'&&!context.authorized)return ws.close(1008,'unauthorized');for(const peer of context.peers||[])if(peer!==ws&&peer.readyState===1)peer.send(JSON.stringify(message));}
function validateRoutedMessage(message){if(['webrtc.offer','webrtc.answer','webrtc.ice'].includes(message.type)){const kind=message.type.slice(7);return validateSignal({kind,data:message.payload});}return true;}
module.exports={route,validateRoutedMessage};
