const test = require('node:test');
const assert = require('node:assert/strict');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { AIR, WOOD } = require('../.test-build/core/materials');

function setup(seed) {
  const d = new DungeonLab(new SimulationEngine(), new WizardLab());
  d.start(seed, { large: true });
  return d;
}

test('seeded four-depth route: optional risk, progressive payout, mandatory third-floor Boss', () => {
  const d = setup('PACE-ICE-81');
  let lastReward = 0;
  for (let depth = 1; depth <= 4; depth++) {
    if (depth !== 1) d.jump(depth);
    const c = d.contract, p = d.wizard.player;
    assert.ok(d.tower.rooms.length >= 12);
    assert.ok(d.layout.enemies.length >= 8);
    assert.ok(c.reward > lastReward);
    lastReward = c.reward;
    assert.ok(Math.hypot(c.pos.x - d.layout.exit.x, c.pos.y - d.layout.exit.y) > 40);
    assert.ok(c.remaining >= 60 * 60);
    assert.equal(c.state, 'offered');
    p.reset(d.layout.exit.x, d.layout.exit.y);
    assert.ok(d.enter());
    assert.equal(c.state, 'offered');
    if (depth === 3) {
      assert.equal(d.run.state, 'playing');
      assert.equal(d.run.floor,3);
      assert.equal(d.boss.name,'感应巨像 · 法拉第熔核');
      assert.equal(d.boss.maxHp,330);
      p.reset(d.layout.exit.x,d.layout.exit.y);
      assert.equal(d.enter(),false);
    } else assert.equal(d.run.state, depth === 4 ? 'choice' : 'rest');
  }
});

test('voluntary encounter requires a real roof breach AND guardian death; reward claimed just once', () => {
  const d = setup('OATH-TEST-7D'), c = d.contract, p = d.wizard.player;
  p.reset(c.pos.x - 3, c.pos.y - 6);
  const prior = d.enemies.targets.length;
  assert.ok(d.enter());
  assert.equal(d.enemies.targets.length, prior + 1);
  assert.ok(c.guardian.elite);
  assert.ok(d.enemies.targets.includes(c.guardian));
  const { x, y } = c.key, w = d.sim.world;
  assert.equal(w.mat[y * w.width + x], WOOD);
  c.guardian.hurt(9999, '采矿光束');
  d.sim.brush(x, y, 0, AIR);
  c.step();
  assert.equal(c.state, 'active');
  d.sim.brush(x, y + 1, 1, AIR);
  c.step();
  assert.equal(c.state, 'ready');
  const before = d.run.gold;
  assert.ok(c.scroll);
  assert.ok(!d.run.projectiles.includes(c.scroll));
  assert.ok(d.enter());
  assert.equal(d.run.gold, before + c.reward);
  assert.ok(d.run.projectiles.includes(c.scroll));
  assert.equal(d.enter(), false);
  assert.equal(d.run.gold, before + c.reward);
});

test('deadline tracks playing ticks, not real time; expiration never locks the portal', () => {
  const d = setup('CLOCK-ROOM'), c = d.contract, p = d.wizard.player;
  p.reset(c.pos.x - 3, c.pos.y - 6);
  d.enter();
  c.remaining = 1;
  d.step();
  assert.equal(c.state, 'expired');
  assert.equal(d.run.gold, 0);
  p.reset(d.layout.exit.x, d.layout.exit.y);
  assert.ok(d.enter());
});
