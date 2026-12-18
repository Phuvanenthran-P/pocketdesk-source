'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { createServer } = require('../../server/src/create-server');

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const connect = (port) => new Promise((resolve, reject) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  socket.messageQueue = [];
  socket.messageWaiters = [];
  socket.on('message', (data) => {
    const waiter = socket.messageWaiters.shift();
    if (waiter) waiter.resolve(JSON.parse(data));
    else socket.messageQueue.push(JSON.parse(data));
  });
  socket.once('open', () => resolve(socket));
  socket.once('error', reject);
});
const nextMessage = (socket) => socket.messageQueue.length
  ? Promise.resolve(socket.messageQueue.shift())
  : new Promise((resolve, reject) => {
    socket.messageWaiters.push({ resolve, reject });
    socket.once('error', reject);
  });
const send = (socket, message) => socket.send(JSON.stringify(message));

test('host and mobile viewer connect only after credential check and desktop approval', async (t) => {
  const { server, wss } = createServer({ pairingTtlMs: 10_000 });
  await listen(server);
  t.after(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });
  const port = server.address().port;
  const host = await connect(port);
  const initialConfig = await nextMessage(host);
  assert.equal(initialConfig.type, 'ice-server-config');
  const sentAt = Date.now();
  const pong = nextMessage(host);
  send(host, { type: 'app-ping', sentAt });
  assert.deepEqual(await pong, { type: 'app-pong', sentAt });
  const registered = nextMessage(host);
  send(host, { type: 'register-host' });
  const credentials = await registered;
  assert.equal(credentials.type, 'host-registered');
  assert.match(credentials.code, /^\d{6}$/);
  assert.notEqual(credentials.hostToken, credentials.pairingCredential, 'viewer credential must not grant host recovery access');

  const viewer = await connect(port);
  await nextMessage(viewer);
  const rejection = nextMessage(viewer);
  send(viewer, { type: 'join-viewer', code: credentials.code, pairingCredential: 'incorrect-credential' });
  assert.equal((await rejection).type, 'pairing-rejection');

  const approvalRequest = nextMessage(host);
  const pendingApproval = nextMessage(viewer);
  send(viewer, { type: 'join-viewer', code: credentials.code, pairingCredential: credentials.pairingCredential });
  const request = await approvalRequest;
  assert.equal(request.type, 'viewer-approval-request');
  assert.equal((await pendingApproval).type, 'viewer-approval-pending');

  const hostResult = nextMessage(host);
  const hostConnected = nextMessage(host);
  const viewerConnected = nextMessage(viewer);
  send(host, { type: 'approve-viewer', requestId: request.requestId });
  assert.equal((await hostResult).approved, true);
  assert.equal((await hostConnected).type, 'viewer-connected');
  const joined = await viewerConnected;
  assert.equal(joined.type, 'viewer-joined');
  assert.equal(joined.viewerAuthorized, true);
  assert.notEqual(joined.token, credentials.hostToken, 'approved viewer receives a distinct reconnect token');
  assert.notEqual(joined.token, credentials.pairingCredential, 'approved viewer does not retain the host pairing credential');

  const attacker = await connect(port);
  await nextMessage(attacker);
  const hostDenied = nextMessage(attacker);
  send(attacker, { type: 'resume-host', code: credentials.code, hostToken: credentials.pairingCredential });
  assert.equal((await hostDenied).type, 'host-unavailable');
  attacker.close();

  const viewerDisconnected = nextMessage(host);
  viewer.close();
  await new Promise((resolve) => viewer.once('close', resolve));
  assert.equal((await viewerDisconnected).type, 'viewer-disconnected');
  const reconnectedViewer = await connect(port);
  await nextMessage(reconnectedViewer);
  const hostViewerReconnected = nextMessage(host);
  const viewerRejoined = nextMessage(reconnectedViewer);
  send(reconnectedViewer, { type: 'join-viewer', code: credentials.code, token: joined.token });
  assert.equal((await hostViewerReconnected).type, 'viewer-connected');
  assert.equal((await viewerRejoined).type, 'viewer-joined');

  const revokedViewer = nextMessage(reconnectedViewer);
  const revokedHost = nextMessage(host);
  send(host, { type: 'revoke-viewer' });
  assert.equal((await revokedViewer).type, 'viewer-revoked');
  const revocation = await revokedHost;
  assert.equal(revocation.type, 'viewer-revocation-result');
  assert.equal(revocation.revoked, true);
  assert.notEqual(revocation.pairingCredential, credentials.pairingCredential);

  const rotated = nextMessage(host);
  send(host, { type: 'rotate-pairing-credential' });
  const replacement = await rotated;
  assert.equal(replacement.type, 'host-registered');
  assert.notEqual(replacement.pairingCredential, revocation.pairingCredential);

  host.close();
  reconnectedViewer.close();
});

test('host can resume its approved session after its signaling socket reconnects', async (t) => {
  const { server, wss } = createServer({ pairingTtlMs: 10_000 });
  await listen(server);
  t.after(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });
  const port = server.address().port;
  const host = await connect(port);
  await nextMessage(host);
  const registered = nextMessage(host);
  send(host, { type: 'register-host' });
  const credentials = await registered;
  const viewer = await connect(port);
  await nextMessage(viewer);
  const requestFromHost = nextMessage(host);
  const pendingFromViewer = nextMessage(viewer);
  send(viewer, { type: 'join-viewer', code: credentials.code, pairingCredential: credentials.pairingCredential });
  const request = await requestFromHost;
  await pendingFromViewer;
  const hostResult = nextMessage(host);
  const hostConnected = nextMessage(host);
  const viewerJoined = nextMessage(viewer);
  send(host, { type: 'approve-viewer', requestId: request.requestId });
  await Promise.all([hostResult, hostConnected, viewerJoined]);

  const viewerNotice = nextMessage(viewer);
  host.close();
  await new Promise((resolve) => host.once('close', resolve));
  assert.equal((await viewerNotice).type, 'host-disconnected');

  const resumedHost = await connect(port);
  await nextMessage(resumedHost);
  const resumed = nextMessage(resumedHost);
  const viewerResumed = nextMessage(viewer);
  send(resumedHost, { type: 'resume-host', code: credentials.code, hostToken: credentials.hostToken });
  assert.equal((await resumed).type, 'host-resumed');
  assert.equal((await viewerResumed).type, 'host-resumed');
  const relayedOffer = nextMessage(viewer);
  send(resumedHost, { type: 'offer', payload: { type: 'offer', sdp: 'test' } });
  assert.equal((await relayedOffer).type, 'offer');
  resumedHost.close();
  viewer.close();
});
