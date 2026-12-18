'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const {parseIceServers,positiveInt}=require('../../server/src/config/environment');
test('parses valid STUN and TURN configuration',()=>{assert.deepEqual(parseIceServers('[{"urls":["stun:example.test","turn:example.test:3478"],"username":"u","credential":"p"}]')[0].urls.length,2)});
test('rejects malformed ICE configuration',()=>{assert.throws(()=>parseIceServers('{bad-json}'),/must be valid JSON/);assert.throws(()=>parseIceServers('[]'),/non-empty array/);assert.throws(()=>parseIceServers('[{"urls":"https://example.test"}]'),/invalid STUN\/TURN URL/)});
test('rejects invalid ports',()=>{assert.equal(positiveInt('8787','PORT',1),8787);assert.throws(()=>positiveInt('0','PORT',1),/between 1 and 65535/);assert.throws(()=>positiveInt('abc','PORT',1),/between 1 and 65535/)});
