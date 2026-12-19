'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { validateInput } = require('../../shared/protocol/input-schema');
const { RemoteInputBridge } = require('../../apps/desktop/electron/remote-input-bridge.cjs');

test('validates bounded remote text input including Unicode', () => {
  assert.equal(validateInput({ action: 'text.type', text: 'Hello, 世界!' }).ok, true);
  assert.equal(validateInput({ action: 'text.type', text: '' }).ok, false);
  assert.equal(validateInput({ action: 'text.type', text: 'x'.repeat(1001) }).ok, false);
});

test('normalizes viewer text messages for the authorized Windows bridge', () => {
  const bridge = new RemoteInputBridge('unused-test-command');
  assert.deepEqual(bridge.normalizeInput({ version: 1, type: 'text-input', text: 'Hello, 🙂' }), { action: 'text.type', text: 'Hello, 🙂' });
  assert.throws(() => bridge.normalizeInput({ version: 1, type: 'text-input', text: 'x'.repeat(1001) }), /Invalid remote input payload/);
});

test('normalizes allowed key-down and key-up events for the Windows bridge', () => {
  const bridge = new RemoteInputBridge('unused-test-command');
  assert.deepEqual(bridge.normalizeInput({ version: 1, type: 'key-down', key: 'Backspace' }), { action: 'key.down', key: 'Backspace' });
  assert.deepEqual(bridge.normalizeInput({ version: 1, type: 'key-up', key: 'a' }), { action: 'key.up', key: 'a' });
  assert.throws(() => bridge.normalizeInput({ version: 1, type: 'key-down', key: 'UnrecognizedKey' }), /Invalid remote input payload/);
});

test('remote input probe reports disabled sessions without starting the native process', async () => {
  const bridge = new RemoteInputBridge('unused-test-command', { isWindows: false });
  assert.deepEqual(await bridge.probe(), {
    ok: false,
    error: 'Approve and connect the mobile viewer, then start screen sharing before enabling remote control.',
  });
});

test('remote input probe only succeeds after Windows accepts a real input event', async () => {
  const executable = path.join(os.tmpdir(), `pocketdesk-bridge-${process.pid}.exe`);
  fs.writeFileSync(executable, 'test');
  const bridgeProcess = new EventEmitter();
  bridgeProcess.stdout = new PassThrough();
  bridgeProcess.stderr = new PassThrough();
  bridgeProcess.stdin = new PassThrough();
  bridgeProcess.kill = () => {};
  const bridge = new RemoteInputBridge(executable, {
    isWindows: false,
    spawnProcess: () => bridgeProcess,
  });
  bridge.setSession({ authorized: true, connected: true, capturing: true, streaming: true });
  bridge.setEnabled(true);
  const result = bridge.probe();
  await new Promise((resolve) => setImmediate(resolve));
  bridgeProcess.stdout.write('{"ok":true}\n');
  assert.deepEqual(await result, { ok: true, elevated: false });
  bridge.stop();
  fs.unlinkSync(executable);
});

test('a stale bridge exit cannot clear a replacement process or its queued input', async () => {
  const executable = path.join(os.tmpdir(), `pocketdesk-bridge-race-${process.pid}.exe`);
  fs.writeFileSync(executable, 'test');
  const children = [];
  const bridge = new RemoteInputBridge(executable, {
    isWindows: false,
    spawnProcess: () => {
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new PassThrough();
      child.kill = () => {};
      children.push(child);
      return child;
    },
  });
  bridge.setSession({ authorized: true, connected: true, capturing: true, streaming: true });
  bridge.setEnabled(true);

  const firstInput = bridge.send({ version: 1, type: 'key-down', key: 'a' });
  const firstRejected = assert.rejects(firstInput, /Native input bridge stopped/);
  bridge.stop();
  const replacementInput = bridge.send({ version: 1, type: 'key-down', key: 'b' });
  const replacement = children[1];

  children[0].emit('exit', 0, null);
  replacement.stdout.write('{"ok":true}\n');

  assert.deepEqual(await replacementInput, { ok: true });
  await firstRejected;
  assert.equal(bridge.child, replacement);
  bridge.stop();
  fs.unlinkSync(executable);
});

test('creates and validates mobile text messages within protocol limits', async () => {
  const { createViewerText, parseViewerInputMessage } = await import('../../apps/web-client/src/services/remote-input/protocol.mjs');
  assert.deepEqual(parseViewerInputMessage(createViewerText('Hello, 世界!')), { version: 1, type: 'text-input', text: 'Hello, 世界!' });
  assert.deepEqual(parseViewerInputMessage(createViewerText('a b')), { version: 1, type: 'text-input', text: 'a b' });
  assert.deepEqual(parseViewerInputMessage(createViewerText('  ')), { version: 1, type: 'text-input', text: '  ' });
  assert.equal(createViewerText(''), null);
  assert.equal(createViewerText('x'.repeat(1001)), null);
});

test('extracts inserted mobile text without dropping spaces or consecutive words', async () => {
  const { insertedText } = await import('../../apps/web-client/src/services/remote-input/text-delta.mjs');
  let input = '';
  const typed = [];
  for (const next of ['h', 'he', 'hel', 'hell', 'hello', 'hello ', 'hello w', 'hello wo', 'hello wor', 'hello worl', 'hello world']) {
    const inserted = insertedText(input, next);
    if (inserted) typed.push(inserted);
    input = next;
  }
  assert.deepEqual(typed, ['h', 'e', 'l', 'l', 'o', ' ', 'w', 'o', 'r', 'l', 'd']);

  assert.equal(insertedText('hello world', 'hello  world'), ' ');
  assert.equal(insertedText('hello world', 'hello brave world'), 'brave ');
  assert.equal(insertedText('hello world', 'hello worl'), ''); // deletion is sent as a key event
  assert.equal(insertedText('hello', 'hello'), '');
  assert.equal(insertedText('', '🙂 '), '🙂 ');
});

test('signals editable laptop targets to the mobile keyboard without activating for ordinary taps', async () => {
  const { createHostControlState, parseHostControlState } = await import('../../apps/web-client/src/services/remote-input/protocol.mjs');
  assert.deepEqual(parseHostControlState(createHostControlState(true, true)), {
    version: 1, type: 'control-state', enabled: true, textFieldFocused: true,
  });
  assert.deepEqual(parseHostControlState(createHostControlState(true, false)), {
    version: 1, type: 'control-state', enabled: true, textFieldFocused: false,
  });
  assert.deepEqual(parseHostControlState(JSON.stringify({ version: 1, type: 'control-state', enabled: true })), {
    version: 1, type: 'control-state', enabled: true, textFieldFocused: false,
  });
});
