'use strict';const test=require('node:test');const assert=require('node:assert/strict');const {PairingService}=require('../../server/src/services/pairing-service');
test('pairing code is single use',()=>{const p=new PairingService(1000);const r=p.create();assert.equal(p.consume(r.pairingCode).token,r.token);assert.equal(p.consume(r.pairingCode),null);});
test('expired pairing code is rejected',()=>{const p=new PairingService(0);const r=p.create();assert.equal(p.consume(r.pairingCode),null);});
