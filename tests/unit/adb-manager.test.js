'use strict';const test=require('node:test');const assert=require('node:assert/strict');const {parseDevices}=require('../../apps/desktop/android-control/adb-manager.cjs');
test('parses authorized, unauthorized, and offline adb states',()=>assert.deepEqual(parseDevices('List of devices attached\nabc\tdevice\nxyz\tunauthorized\nold\toffline\n'),[{serial:'abc',state:'device'},{serial:'xyz',state:'unauthorized'},{serial:'old',state:'offline'}]));
test('parses an empty adb device list',()=>assert.deepEqual(parseDevices('List of devices attached\n'),[]));
