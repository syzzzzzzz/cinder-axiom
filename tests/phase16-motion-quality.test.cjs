const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LightBudget, shouldDowngradeMotionLight } = require('../.test-build/render/LightBudget');
const { selectLightingBackend, motionProbeScale, postQuality } = require('../.test-build/render/RenderQuality');
const { QUALITY_PROFILES } = require('../.test-build/perf/QualityProfiles');

test('auto motion budgets change RC workload only, never the lighting backend', () => {
  for (const p of Object.values(QUALITY_PROFILES)) {
    const timer = new LightBudget(), seen = new Set();
    let spent = 0;
    for (let frame = 0; frame < 75; frame++) {
      const moving = frame >= 8 && frame <= 29;
      const motion = timer.update(frame * 17, frame >= 42 && frame <= 49 ? 31 : 17, true,
        shouldDowngradeMotionLight(p.tier, moving));
      const scale = motionProbeScale(p.rcScale, motion);
      assert.ok(scale <= p.rcScale && scale >= 0.5);
      if (motion) spent++;
      seen.add(selectLightingBackend('auto', true));
    }
    assert.ok(spent > 0);
    assert.deepEqual([...seen], ['rc']);
    assert.equal(selectLightingBackend('auto', false), 'legacy');
  }
  assert.equal(selectLightingBackend('legacy', true), 'legacy');
  assert.equal(selectLightingBackend('split', true), 'split');
});
test('filmic budgets keep expensive features on ULTRA/HIGH only; high and low probe scales are bounded', () => {
  const p = QUALITY_PROFILES;
  assert.deepEqual([p.ULTRA,p.HIGH,p.BALANCED,p.LOW].map(postQuality), [1,2,3,3]);
  assert.equal(motionProbeScale(1, true), 0.84);
  assert.equal(motionProbeScale(0.5, true), 0.5);
  assert.equal(motionProbeScale(0.75, false), 0.75);
});
