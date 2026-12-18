'use strict';
const test = require('node:test')
const assert = require('node:assert/strict')
const { CaptureManager } = require('../../apps/desktop/windows-control/capture-manager.cjs')

test('capture manager selects and stops a display source', async () => {
  const capturer = { getSources: async () => [{ id: 'screen:1:0', name: 'Primary display' }] }
  const manager = new CaptureManager(capturer)
  assert.deepEqual(await manager.selectSource('screen:1:0'), { id: 'screen:1:0', name: 'Primary display' })
  assert.equal(manager.status.running, true)
  manager.stop()
  assert.deepEqual(manager.status, { running: false, source: null })
})

test('capture manager rejects unknown sources', async () => {
  const manager = new CaptureManager({ getSources: async () => [] })
  await assert.rejects(() => manager.selectSource('missing'), /capture source not found/)
})
