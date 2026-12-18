'use strict';
function disconnect(ws,{pairing}={}){
  if (ws.pairingRequest) {
    const request = ws.pairingRequest;
    clearTimeout(request.timer);
    if (pairing?.requests?.get(request.code) === request) pairing.requests.delete(request.code);
    request.host?.send(JSON.stringify({ type: 'viewer-approval-cancelled', requestId: request.id }));
    ws.pairingRequest = undefined;
  }
  if (ws.pairingRole === 'host' && ws.hostPairing) {
    const code = ws.hostPairing.pairingCode;
    if (pairing?.hosts?.get(code) === ws) pairing.hosts.delete(code);
    const pendingRequest = pairing?.requests?.get(code);
    if (pendingRequest?.host === ws) {
      clearTimeout(pendingRequest.timer);
      pairing.requests.delete(code);
      pendingRequest.viewer.pairingRequest = undefined;
      if (pendingRequest.viewer.readyState === 1) pendingRequest.viewer.send(JSON.stringify({ type: 'viewer-approval-timeout' }));
    }
  }
  if (ws.session) {
    const session = ws.session;
    session.clients.delete(ws);
    const active = ws.pairingRole === 'host' && pairing?.active?.get(ws.hostPairing?.pairingCode);
    const isCurrentHost = ws.pairingRole !== 'host' || !active || active.host === ws;
    if (isCurrentHost) {
      const type = ws.pairingRole === 'host' ? 'host-disconnected' : 'viewer-disconnected';
      for (const peer of session.clients) if (peer.readyState === 1) peer.send(JSON.stringify({ type }));
    }
    ws.session = undefined;
  }
}
module.exports={disconnect};
