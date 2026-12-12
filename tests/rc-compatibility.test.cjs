const {test}=require('node:test');
const assert=require('node:assert/strict');
const {disableRcAfterLoss,rcRecoveryBlock}=require('../.test-build/render/RcCompatibility');
test('emergency RC quarantine starts clear and stays active after a real failure',()=>{
  assert.equal(rcRecoveryBlock(),null);
  disableRcAfterLoss();disableRcAfterLoss();
  assert.match(rcRecoveryBlock(),/应急/);
});
