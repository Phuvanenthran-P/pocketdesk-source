'use strict';const test=require('node:test');const assert=require('node:assert/strict');const {validateInput}=require('../../shared/protocol/input-schema');
test('accepts pointer movement',()=>assert.equal(validateInput({action:'pointer.move',x:10,y:20}).ok,true));
test('rejects malformed input',()=>assert.equal(validateInput({action:'pointer.move',x:'10',y:20}).ok,false));
test('accepts keyboard transitions',()=>assert.equal(validateInput({action:'key.down',key:'Enter'}).ok,true));
