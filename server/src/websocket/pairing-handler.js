'use strict';

const { randomUUID, timingSafeEqual, createHash } = require('node:crypto');
const { token } = require('../security/credentials');

function sameSecret(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function secretDigest(value) {
  return typeof value === 'string' ? createHash('sha256').update(value).digest('base64url') : '';
}

function handlePairing(ws, message, { pairing, sessions }) {
  pairing.hosts ??= new Map();
  pairing.requests ??= new Map();
  pairing.active ??= new Map();

  if (message.type === 'register-host') {
    if (ws.hostPairing) {
      const code = ws.hostPairing.pairingCode;
      const active = pairing.active.get(code);
      if (active?.host === ws) {
        ws.send(JSON.stringify({ type: 'host-resumed', code, viewerAuthorized: true, viewerConnected: [...active.session.clients].some((client) => client !== ws && client.readyState === 1) }));
      } else {
        const existing = pairing.pending.get(code);
        if (existing) ws.send(JSON.stringify({ type: 'host-registered', code, hostToken: ws.hostPairing.token, pairingCredential: existing.token, pairingCredentialExpiresAt: existing.expiresAt }));
        else ws.send(JSON.stringify({ type: 'host-unavailable' }));
      }
      return true;
    }
    const record = pairing.create();
    const hostToken = token();
    pairing.hosts.set(record.pairingCode, ws);
    ws.hostPairing = { pairingCode: record.pairingCode, token: hostToken, tokenDigest: secretDigest(hostToken) };
    ws.pairingRole = 'host';
    ws.send(JSON.stringify({ type: 'host-registered', code: record.pairingCode, hostToken, pairingCredential: record.token, pairingCredentialExpiresAt: record.expiresAt }));
    return true;
  }

  if (message.type === 'resume-host') {
    const active = pairing.active.get(String(message.code));
    if (!active || !sameSecret(secretDigest(message.hostToken), active.hostTokenDigest)) {
      ws.send(JSON.stringify({ type: 'host-unavailable' }));
      return true;
    }
    if (active.host && active.host !== ws) active.host.close(1012, 'host resumed on a new connection');
    active.host = ws;
    active.session.clients.add(ws);
    ws.session = active.session;
    ws.pairingRole = 'host';
    ws.hostPairing = { pairingCode: active.code, token: message.hostToken, tokenDigest: active.hostTokenDigest };
    ws.send(JSON.stringify({ type: 'host-resumed', code: active.code, viewerAuthorized: true, viewerConnected: [...active.session.clients].some((client) => client !== ws && client.readyState === 1) }));
    for (const client of active.session.clients) {
      if (client !== ws && client.readyState === 1) client.send(JSON.stringify({ type: 'host-resumed' }));
    }
    return true;
  }

  if (message.type === 'rotate-pairing-credential') {
    const code = ws.hostPairing?.pairingCode;
    if (ws.pairingRole !== 'host' || !code || pairing.active.has(code) || pairing.requests.has(code)) {
      ws.send(JSON.stringify({ type: 'pairing-credential-rotation-result', rotated: false, message: 'Revoke the approved viewer and finish pending requests before rotating the credential.' }));
      return true;
    }
    const record = pairing.rotate(code);
    pairing.hosts.set(code, ws);
    ws.send(JSON.stringify({ type: 'host-registered', code, hostToken: ws.hostPairing.token, pairingCredential: record.token, pairingCredentialExpiresAt: record.expiresAt }));
    return true;
  }

  if (message.type === 'revoke-viewer') {
    const code = ws.hostPairing?.pairingCode;
    const active = pairing.active.get(code);
    if (ws.pairingRole !== 'host' || !active || active.host !== ws) {
      ws.send(JSON.stringify({ type: 'viewer-revocation-result', revoked: false, message: 'No active viewer session can be revoked.' }));
      return true;
    }
    pairing.active.delete(code);
    pairing.hosts.set(code, ws);
    const record = pairing.rotate(code);
    const viewer = [...active.session.clients].find((client) => client !== ws && client.pairingRole === 'viewer');
    active.session.clients.delete(ws);
    if (viewer) active.session.clients.delete(viewer);
    sessions.remove(active.session.id);
    ws.session = undefined;
    if (viewer) {
      viewer.session = undefined;
      viewer.pairingRole = undefined;
      viewer.send(JSON.stringify({ type: 'viewer-revoked' }));
      viewer.close(1000, 'viewer access revoked');
    }
    ws.send(JSON.stringify({ type: 'viewer-revocation-result', revoked: true, pairingCredential: record.token, pairingCredentialExpiresAt: record.expiresAt }));
    return true;
  }

  if (message.type === 'join-viewer') {
    const code = String(message.code || message.pairingCode || '');
    const active = pairing.active.get(code);
    if (active && sameSecret(message.token, active.viewerToken)) {
      for (const client of active.session.clients) {
        if (client.pairingRole === 'viewer') {
          active.session.clients.delete(client);
          client.session = undefined;
          if (client.readyState === 1) client.close(1012, 'viewer reconnected');
        }
      }
      active.session.clients.add(ws);
      ws.session = active.session;
      ws.pairingRole = 'viewer';
      const host = active.host;
      if (host?.readyState === 1) host.send(JSON.stringify({ type: 'viewer-connected', sessionId: active.session.id, viewerAuthorized: true }));
      ws.send(JSON.stringify({ type: 'viewer-joined', sessionId: active.session.id, token: active.viewerToken, viewerAuthorized: true }));
      return true;
    }
    const record = pairing.pending.get(code);
    const host = pairing.hosts.get(code);
    if (!record || record.expiresAt <= Date.now() || !host || host.readyState !== 1 || !sameSecret(message.pairingCredential, record.token)) {
      ws.send(JSON.stringify({ type: 'pairing-rejection', reason: 'invalid-or-expired-credential' }));
      return true;
    }
    const existing = pairing.requests.get(code);
    if (existing) {
      ws.send(JSON.stringify({ type: 'viewer-approval-pending', requestId: existing.id }));
      return true;
    }
    const request = { id: randomUUID(), code, record, host, viewer: ws, expiresAt: Date.now() + 60_000 };
    pairing.requests.set(code, request);
    ws.pairingRequest = request;
    ws.pairingRole = 'viewer';
    host.send(JSON.stringify({ type: 'viewer-approval-request', requestId: request.id, expiresAt: request.expiresAt }));
    ws.send(JSON.stringify({ type: 'viewer-approval-pending', requestId: request.id, expiresAt: request.expiresAt }));
    request.timer = setTimeout(() => {
      if (pairing.requests.get(code) !== request) return;
      pairing.requests.delete(code);
      if (request.viewer.readyState === 1) request.viewer.send(JSON.stringify({ type: 'viewer-approval-timeout' }));
      if (request.host.readyState === 1) request.host.send(JSON.stringify({ type: 'viewer-approval-expired', requestId: request.id }));
    }, 60_000);
    request.timer.unref?.();
    return true;
  }

  if (message.type === 'approve-viewer' || message.type === 'reject-viewer') {
    const request = [...pairing.requests.values()].find((candidate) => candidate.host === ws && candidate.id === message.requestId);
    if (!request) {
      ws.send(JSON.stringify({ type: 'viewer-approval-result', approved: false, message: 'This approval request has expired.' }));
      return true;
    }
    clearTimeout(request.timer);
    pairing.requests.delete(request.code);
    const approved = message.type === 'approve-viewer';
    if (!approved) {
      pairing.pending.delete(request.code);
      request.viewer.send(JSON.stringify({ type: 'viewer-rejected' }));
      ws.send(JSON.stringify({ type: 'viewer-approval-result', approved: false }));
      return true;
    }
    if (request.record.expiresAt <= Date.now() || pairing.pending.get(request.code) !== request.record || request.viewer.readyState !== 1) {
      ws.send(JSON.stringify({ type: 'viewer-approval-result', approved: false, message: 'The pairing credential expired. Generate a new one.' }));
      return true;
    }
    pairing.pending.delete(request.code);
    pairing.hosts.delete(request.code);
    const record = request.record;
    const session = sessions.create();
    session.clients.add(ws);
    session.clients.add(request.viewer);
    ws.session = session;
    request.viewer.session = session;
    request.viewer.pairingRequest = undefined;
    request.viewer.pairingRole = 'viewer';
    const viewerToken = token();
    pairing.active.set(request.code, { code: request.code, hostTokenDigest: ws.hostPairing?.tokenDigest, viewerToken, session, host: ws });
    ws.send(JSON.stringify({ type: 'viewer-approval-result', approved: true }));
    ws.send(JSON.stringify({ type: 'viewer-connected', sessionId: session.id, viewerAuthorized: true }));
    request.viewer.send(JSON.stringify({ type: 'viewer-joined', sessionId: session.id, token: viewerToken, viewerAuthorized: true }));
    return true;
  }

  return false;
}

module.exports = { handlePairing };
