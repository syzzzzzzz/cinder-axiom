const {test}=require('node:test');
const assert=require('node:assert/strict');
const {disableRcAfterFailure,rcRecoveryBlock}=require('../.test-build/render/RcCompatibility');
test('emergency RC quarantine starts clear and stays active after a real failure',()=>{
  assert.equal(rcRecoveryBlock(),null);
  disableRcAfterFailure();disableRcAfterFailure();
  assert.match(rcRecoveryBlock(),/应急/);
});
