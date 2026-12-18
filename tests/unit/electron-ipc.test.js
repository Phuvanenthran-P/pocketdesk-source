'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerIpc } = require('../../apps/desktop/electron/ipc-handlers.cjs');

function createHarness(isTrustedSender) {
  const handlers = new Map();
  let calls = 0;
  registerIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    deviceManager: { list: async () => { calls += 1; return []; }, get: () => null },
    scrcpyManager: { available: false, running: false, start: async () => 0, stop() {} },
    captureManager: null,
    remoteInputBridge: { setEnabled: () => ({ ok: true }), setSession: () => ({ ok: true }), send: async () => ({ ok: true }) },
    isTrustedSender,
  });
  return { handlers, getCalls: () => calls };
}

test('Electron IPC rejects untrusted renderer origins before desktop capabilities run', async () => {
  const harness = createHarness(() => false);
  await assert.rejects(harness.handlers.get('android:status')({ sender: {} }), /Untrusted renderer/);
  await assert.rejects(harness.handlers.get('remote-control:set-enabled')({ sender: {} }, true), /Untrusted renderer/);
  assert.equal(harness.getCalls(), 0);
});

test('Electron IPC permits the trusted application renderer', async () => {
  const harness = createHarness(() => true);
  const result = await harness.handlers.get('android:status')({ sender: {} });
  assert.deepEqual(result, { scrcpyAvailable: false, scrcpyRunning: false });
  assert.equal(harness.getCalls(), 1);
});
