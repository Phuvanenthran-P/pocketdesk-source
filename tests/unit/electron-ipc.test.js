'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerIpc } = require('../../apps/desktop/electron/ipc-handlers.cjs');

function createHarness(isTrustedSender, confirmRemoteControl = async () => false) {
  const handlers = new Map();
  let calls = 0;
  let remoteEnableCalls = 0;
  registerIpc({
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    deviceManager: { list: async () => { calls += 1; return []; }, get: () => null },
    scrcpyManager: { available: false, running: false, start: async () => 0, stop() {} },
    captureManager: null,
    remoteInputBridge: { setEnabled: (enabled) => { remoteEnableCalls += Number(enabled); return { ok: true }; }, setSession: () => ({ ok: true }), send: async () => ({ ok: true }) },
    isTrustedSender,
    confirmRemoteControl,
  });
  return { handlers, getCalls: () => calls, getRemoteEnableCalls: () => remoteEnableCalls };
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

test('remote control requires a desktop confirmation before enabling native input', async () => {
  const denied = createHarness(() => true, async () => false);
  const denial = await denied.handlers.get('remote-control:set-enabled')({ sender: {} }, true);
  assert.equal(denial.ok, false);
  assert.match(denial.error, /Desktop approval/);
  assert.equal(denied.getRemoteEnableCalls(), 0);

  const approved = createHarness(() => true, async () => true);
  assert.deepEqual(await approved.handlers.get('remote-control:set-enabled')({ sender: {} }, true), { ok: true });
  assert.equal(approved.getRemoteEnableCalls(), 1);
});
