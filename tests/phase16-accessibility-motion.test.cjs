const assert = require('node:assert/strict');
const { test } = require('node:test');
const { hitWhite, warningFraction } = require('../.test-build/gameplay/SpriteSignals');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { presentationZoom, preferReducedMotion, screenShake } = require('../.test-build/ui/MotionPreference');

test('reduce shake and white hit strobes without changing state or hiding the real windup', () => {
  const actor = new Enemy('STONE_TURRET', 12, 22);
  actor.charge = 20;
  const before = warningFraction(actor);
  try {
    assert.equal(screenShake(6), 6);
    assert.equal(presentationZoom(1.1), 1.1);
    assert.equal(hitWhite(actor, 48), false);
    preferReducedMotion(true);
    actor.hurt(4, '环境落石');
    assert.equal(hitWhite(actor, actor.hp, true), false);
    assert.equal(hitWhite(actor, actor.hp, true), false);
    assert.equal(warningFraction(actor), before);
    assert.equal(actor.hp, 44);
    assert.equal(screenShake(6), 0);
    assert.equal(presentationZoom(1.1), 1);
    preferReducedMotion(false);
    actor.hurt(4, '环境落石');
    assert.equal(hitWhite(actor, actor.hp, true), true);
    assert.equal(hitWhite(actor, actor.hp, true), true);
    assert.equal(hitWhite(actor, actor.hp, true), false);
  } finally { preferReducedMotion(false); }
});
