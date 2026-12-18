const test = require('node:test');
const assert = require('node:assert/strict');
const { ScrcpyManager } = require('../../apps/desktop/android-control/scrcpy-manager.cjs');

test('scrcpy manager reports a missing executable clearly', async () => {
  const manager = new ScrcpyManager('__missing_scrcpy_for_test__');
  await assert.rejects(manager.start('emulator-test'), /Unable to start scrcpy: spawn __missing_scrcpy_for_test__ ENOENT/);
  assert.equal(manager.running, false);
  assert.equal(manager.lastError.code, 'ENOENT');
});
