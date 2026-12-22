'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('validates mobile wheel input messages', async () => {
  const { createViewerWheel, parseViewerInputMessage } = await import('../../apps/web-client/src/services/remote-input/protocol.mjs');
  const message = createViewerWheel(42);
  assert.equal(typeof message, 'string');
  assert.deepEqual(parseViewerInputMessage(message), { version: 1, type: 'wheel', delta: 42 });
  assert.equal(parseViewerInputMessage(JSON.stringify({ version: 1, type: 'wheel', delta: 1201 })), null);
});
