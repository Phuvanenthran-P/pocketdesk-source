'use strict';
function relay(ws,message){if(!ws.session)return false;for(const peer of ws.session.clients)if(peer!==ws&&peer.readyState===1)peer.send(JSON.stringify(message));return true;}
module.exports={relay};
