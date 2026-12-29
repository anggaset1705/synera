const test=require('node:test');
const assert=require('node:assert/strict');
test('addition',()=>assert.equal(require('../math.cjs').add(2,3),5));
