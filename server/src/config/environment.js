'use strict';
const defaultIceServers=[{urls:'stun:stun.l.google.com:19302'}];
function positiveInt(value,name,fallback){const parsed=Number(value??fallback);if(!Number.isInteger(parsed)||parsed<1||parsed>65535)throw new Error(`${name} must be an integer between 1 and 65535`);return parsed;}
function parseIceServers(raw=process.env.ICE_SERVERS_JSON){
  if (!raw) return defaultIceServers;
  let parsed;
  try { parsed=JSON.parse(raw); } catch (error) { throw new Error(`ICE_SERVERS_JSON must be valid JSON: ${error.message}`); }
  if (!Array.isArray(parsed)||parsed.length===0) throw new Error('ICE_SERVERS_JSON must be a non-empty array');
  for (const [index,server] of parsed.entries()) {
    const urls=Array.isArray(server?.urls)?server.urls:[server?.urls];
    if (!urls.length||urls.some(url=>typeof url!=='string'||!/^(stun|turn|turns):/.test(url))) throw new Error(`ICE_SERVERS_JSON[${index}].urls contains an invalid STUN/TURN URL`);
  }
  return parsed;
}
const iceServers=parseIceServers();
module.exports = { port: positiveInt(process.env.PORT,'PORT',8787), host: process.env.HOST || '0.0.0.0', pairingTtlMs: 5 * 60 * 1000, allowedOrigins: (process.env.ALLOWED_ORIGINS || '').split(',').map(s=>s.trim()).filter(Boolean), iceServers, iceTransportPolicy: process.env.ICE_TRANSPORT_POLICY === 'relay' ? 'relay' : 'all', parseIceServers, positiveInt };
