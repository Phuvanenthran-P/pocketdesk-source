'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('maps touch coordinates into the video frame and rejects letterbox taps', async () => {
  const { mapViewerPointer } = await import('../../apps/web-client/src/services/remote-input/pointer-mapper.mjs');
  const rect = { left: 0, top: 0, width: 400, height: 400 };
  assert.deepEqual(mapViewerPointer(200, 200, rect, 1920, 1080), { x: 0.5, y: 0.5 });
  assert.deepEqual(mapViewerPointer(100, 200, rect, 1920, 1080), { x: 0.25, y: 0.5 });
  assert.equal(mapViewerPointer(200, 20, rect, 1920, 1080), null);
  assert.equal(mapViewerPointer(200, 200, rect, 0, 1080), null);
});

test('maps full-screen stretch coordinates across the entire visible video', async () => {
  const { mapViewerPointer } = await import('../../apps/web-client/src/services/remote-input/pointer-mapper.mjs');
  const rect = { left: 10, top: 20, width: 360, height: 800 };
  assert.deepEqual(mapViewerPointer(10, 20, rect, 1920, 1080, 'fill'), { x: 0, y: 0 });
  assert.deepEqual(mapViewerPointer(370, 820, rect, 1920, 1080, 'fill'), { x: 1, y: 1 });
  assert.equal(mapViewerPointer(9, 20, rect, 1920, 1080, 'fill'), null);
});
