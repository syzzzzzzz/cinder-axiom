const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { powers, onKill, onDash } = require('../.test-build/gameplay/AscensionPowers');
const { FOUNDATION, CRACKED } = require('../.test-build/core/TerrainHardness');

function room(...ids) {
  const sim = new SimulationEngine(160, 88);
  const wizard = new WizardLab(), w = wizard.wands;
  w.startAbyssKit();
  w.ascensions = ids;
  const targets = [];
  const d = { sim, wizard, enemies: { audioTargets: targets } };
  function cast(frames = 1, held = false) {
    for (let tick = 0; tick < frames; tick++) w.step(sim, 16, 40, 150, 40, held || tick === 0, targets);
  }
  return { sim, wizard, d, w, targets, cast, world: sim.world };
}

test('升华：双重齐射 adds an actual projectile; both hit, but share one mana payment and infusion', () => {
  assert.equal(new Set(powers.map(p => p.id)).size, 10);
  for (const enabled of [false, true]) {
    const { w, targets, cast } = room(...enabled ? ['double'] : []);
    const mob = new Enemy('GAS_STALKER', 34, 36);
    targets.push(mob);
    const hp = mob.hp, slot = w.slots[0], mana = slot.mana;
    cast();
    const shots = w.exportRuntime().moving;
    assert.equal(shots.length, enabled ? 2 : 1);
    assert.equal(new Set(shots.map(s => s.vy)).size, shots.length);
    assert.equal(slot.mana, mana - 4);
    cast(4);
    assert.ok(Math.abs(hp - mob.hp - 8 * .64 * shots.length) < 1e-8);
    assert.equal(w.casts, 1);
    w.restock();
    slot.infusion = { element: 'CRYO_GEL', remaining: 4 };
    cast();
    const infused = w.exportRuntime();
    assert.equal(slot.infusion.remaining, 3);
    assert.equal(infused.infusions.length, 1);
    assert.equal(infused.moving.length, shots.length);
    assert.ok(infused.moving.every(s => s.infusion === 0));
  }
});

test('升华：all nine together leave mining cost, single ray and the 200ms input gate intact', () => {
  const { sim, w } = room();
  let time = 0;
  const wizard = new WizardLab(() => time), staff = wizard.wands;
  staff.startAbyssKit();
  staff.ascensions = powers.map(p => p.id);
  staff.select(1);
  wizard.player.reset(12, 34);
  wizard.aimX = 120; wizard.aimY = 39;
  wizard.casting = true;
  time = 199;
  wizard.step(sim, []);
  assert.equal(staff.shots, 0);
  time = 200;
  wizard.step(sim, []);
  assert.equal(staff.shots, 1);
  assert.equal(staff.manaCost(), w.manaCost(1));
  assert.equal(staff.slots[1].cooldown, staff.slots[1].castDelay);
  staff.reset();
  assert.equal(staff.ascensions.length, 0);
});

test('升华：引雷回路 chains along water and metal only; a one-cell break stops it', () => {
  for (const shot of ['SPARK_BOLT', 'FIREBALL']) for (const conductor of [M.WATER, M.METAL]) {
    for (const mode of ['normal', 'circuit', 'gap']) {
      const { world, cast, targets, w } = room(...mode === 'normal' ? [] : ['circuit']);
      w.configure(0, 'NONE', shot);
      for (let x = 28; x <= 74; x++) world.set(x, 40, x === 45 && mode === 'gap' ? M.STONE : conductor);
      const wet = new Enemy('GAS_STALKER', 64, 37), dry = new Enemy('GAS_STALKER', 50, 37);
      wet.stains.wet = 80;
      targets.push(dry, wet);
      const hp = wet.hp;
      cast(8);
      assert.equal(wet.hp < hp, mode === 'circuit');
      assert.equal(dry.hp, hp);
    }
  }
});

test('升华：冲锤弹头 increases travel and knockback, dislodges only marked cracked stone', () => {
  for (const enabled of [false, true]) {
    const { world, w, cast, targets } = room(...enabled ? ['hammer'] : []);
    const mob = new Enemy('OIL_SLIME', 40, 36);
    targets.push(mob);
    cast();
    assert.equal(w.exportRuntime().moving[0].x, enabled ? 25 : 21);
    cast(5);
    assert.equal(mob.vx > 2, enabled);
    targets.length = 0;
    w.restock();
    for (let y = 35; y < 46; y++) {
      world.set(32, y, M.STONE);
      world.set(33, y, M.STONE);
      world.flags[y * world.width + 32] |= y <= 40 ? CRACKED : FOUNDATION;
    }
    cast(8);
    assert.equal(world.mat[39 * world.width + 32] !== M.STONE, enabled);
    assert.equal(world.mat[41 * world.width + 32], M.STONE);
    assert.equal(world.mat[40 * world.width + 33], M.STONE);
  }
});

test('升华：法力过载 changes actual burst cadence and consumes double mana', () => {
  const base = room(), fast = room('rapid');
  base.cast(7, true);
  fast.cast(7, true);
  assert.equal(base.w.shots, 1);
  assert.equal(fast.w.shots, 4);
  assert.equal(fast.w.manaCost(), 2 * base.w.manaCost());
  assert.ok(fast.w.slots[0].mana < base.w.slots[0].mana - 25);
  fast.w.restock();
  fast.w.configure(0, 'TRIPLE_CAST', 'FIREBALL');
  assert.equal(fast.w.manaCost(), 66, 'A 90-mana reservoir cannot pay 132; retain normal fire');
  fast.cast();
  assert.equal(fast.w.shots, 7);
});

test('升华：穿阵火矢 and 焦油缚足 stack; one hit per opponent, nothing beyond a wall', () => {
  for (const ids of [[], ['pierce'], ['tar', 'pierce']]) {
    const { world, targets, cast } = room(...ids);
    for (const x of [25, 53, 87]) targets.push(new Enemy('GAS_STALKER', x, 36));
    for (let y = 0; y < world.height; y++) world.set(70, y, M.STONE);
    const [a, b, c] = targets, full = a.hp;
    cast(24);
    assert.ok(Math.abs(full - a.hp - 8 * .64) < 1e-8);
    assert.equal(b.hp, ids.includes('pierce') ? a.hp : full);
    assert.equal(c.hp, full);
    assert.equal(a.stains.movementScale < 1, ids.includes('tar'));
    assert.equal(world.mat.includes(M.STICKY_TAR), ids.includes('tar'));
  }
});

test('升华：翻滚留油 stops at walls, can be ignited, and never paints over the player', () => {
  const { world, wizard, d, sim } = room('slick');
  wizard.player.reset(58, 33);
  world.set(50, 43, M.STONE);
  assert.ok(wizard.player.triggerDash());
  onDash(d);
  assert.equal(world.mat[43 * world.width + 49], M.AIR);
  assert.equal(world.mat[43 * world.width + 50], M.STONE);
  assert.equal(world.mat[43 * world.width + 53], M.OIL);
  assert.equal(world.mat[43 * world.width + 58], M.AIR);
  sim.brush(53, 43, 0, M.SPARK);
  assert.ok(world.flags[43 * world.width + 53] & M.BURNING);
});

test('升华：余烬葬礼 hurts nearby enemies but not through stone; 猎魂换膛 unlocks the next cast', () => {
  const { world, d, w, targets, cast, sim } = room('pyre', 'siphon');
  const killed = new Enemy('OIL_SLIME', 56, 36);
  const open = new Enemy('GAS_STALKER', 66, 36), covered = new Enemy('GAS_STALKER', 45, 36);
  for (let y = 0; y < world.height; y++) world.set(54, y, M.STONE);
  targets.push(open, covered);
  const full = open.hp;
  cast();
  assert.ok(w.slots[0].cooldown);
  killed.hurt(100, 'SPARK_BOLT');
  onKill(d, killed);
  assert.equal(sim.explosions.count, 1);
  assert.equal(open.hp, full - 18);
  assert.equal(covered.hp, full);
  assert.equal(world.mat[39 * world.width + 54], M.STONE);
  assert.equal(w.slots[0].mana, w.slots[0].manaMax);
  cast();
  assert.equal(w.casts, 2);
});

test('升华：余烬葬礼 secondary deaths award 2× essence exactly once across enemy compaction', () => {
  const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
  const { stepAscension } = require('../.test-build/gameplay/Ascension');
  const { sim, wizard } = room(), d = new DungeonLab(sim, wizard);
  d.run.start('CHAIN', { large: true });
  d.run.ascension.owned.push('pyre');
  d.bindCombatNotifications();
  wizard.player.reset(8, 4);
  d.enemies.reset([{ kind:'GAS_STALKER', x:66, y:36 }, { kind:'GAS_STALKER', x:56, y:36 }]);
  const [first, second] = d.enemies.targets;
  first.hurt(first.hp - 1, 'SPARK_BOLT');
  second.hurt(second.hp, 'SPARK_BOLT');
  for (let i = 0; i < 3; i++) {
    sim.step();
    d.enemies.step(sim, wizard.player);
    stepAscension(d);
    assert.ok(first.dead);
    assert.equal(d.enemies.kills, i ? 2 : 1);
    assert.equal(d.enemies.envKills, i ? 1 : 0);
    assert.deepEqual(d.run.ascension.orbs.map(o => o.value), i ? [1, 2] : [1]);
  }
});
