const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { STONE, AIR } = require('../.test-build/core/materials');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DIG_HOLD_MS, wandHazard } = require('../.test-build/gameplay/WandSafety');

function fixture() {
  let time = 0;
  const sim = new SimulationEngine(128, 80), w = new WizardLab(() => time);
  for (let i = 0; i < 128; i++) sim.world.set(i, 52, STONE);
  for (let x = 67; x < 75; x++) for (let y = 32; y < 52; y++) sim.world.set(x, y, STONE);
  w.player.reset(48, 40);
  w.wands.startAbyssKit();
  w.wands.select(1);
  w.aimX = 100; w.aimY = 45;
  const step = ms => { time = ms; w.step(sim, []); };
  step(0);
  return { sim, w, step, cut: () => sim.world.mat[45 * 128 + 67] === AIR };
}

test('P0 · tap / drag before 200 ms only draws sparks, with no payment, heat, terrain or latent tap', () => {
  for (const duration of [0, 120, 149, 179, 199]) {
    const { sim, w, step } = fixture();
    const expected = sim.world.mat.slice(), temperatures = sim.world.temp.slice(), slot = w.wands.slots[1];
    w.casting = w.fireTap = true;
    step(duration);
    // Even an external tap pulse (e.g. a controller edge) cannot bypass the held channel.
    w.fireTap = true;
    w.casting = false;
    step(duration);
    const ink = [];
    w.draw({ globalAlpha: 1, fillRect() { ink.push(this.fillStyle); } }, false, 3, false, false);
    assert.ok(ink.includes('#ffd477'));
    for (let n = 0; n < 16; n++) step(duration + 300 + n * 17);
    assert.deepEqual(sim.world.mat, expected);
    assert.deepEqual(sim.world.temp, temperatures);
    assert.deepEqual([w.wands.casts, w.wands.shots, slot.mana, slot.cooldown, sim.particles.count],
      [0, 0, slot.manaMax, 0, 0]);
  }
});

test('P0 · one continuous hold cuts at 200 ms; repeated input sync and catch-up do not change the deadline', () => {
  const { w, step, cut } = fixture();
  assert.equal(DIG_HOLD_MS, 200);
  w.casting = true;
  for (let n = 0; n < 32; n++) { w.casting = true; step(n * 6); }
  step(199);
  assert.equal(cut(), false);
  step(200);
  assert.equal(cut(), true);
  assert.equal(w.wands.casts, 1);
  for (let n = 1; n < 15; n++) step(200 + n * 17);
  assert.equal(w.wands.casts, 2);
  w.casting = false;
  for (let n = 0; n < 15; n++) step(500 + n * 17);
  assert.equal(w.wands.casts, 2);
});

test('P0 · intent follows the spell; interruption cancels holds and main taps stay instant', () => {
  const { w, step, cut } = fixture();
  w.wands.select(0);
  w.wands.configure(0, 'NONE', 'MINING_LASER');
  w.casting = true;
  step(157);
  w.resetCast();
  w.casting = true;
  step(298);
  assert.equal(cut(), false);
  step(357);
  assert.equal(cut(), true);
  const other = fixture();
  other.w.wands.select(0);
  other.w.casting = other.w.fireTap = true;
  other.w.casting = false;
  other.step(10);
  assert.equal(other.w.wands.casts, 1);
});

test('P0 · hazard cues reflect explosive modifiers, infused charges, acid, digging and program overrides', () => {
  const { w } = fixture();
  const [combat, dig] = w.wands.slots;
  assert.equal(wandHazard(combat), '');
  assert.equal(wandHazard(dig), 'dig');
  assert.ok(w.wands.installProgram(1, ['ON_HIT', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB']));
  assert.equal(wandHazard(dig), '');
  for (const modifier of ['POWDER_PACK', 'ETHER_PRIMER']) assert.equal(wandHazard({ ...combat, modifier }), 'blast');
  for (const projectile of ['ACID_FLASK', 'THERMITE_LANCE']) {
    assert.equal(wandHazard({ ...combat, projectile }), 'breach');
  }
  assert.equal(wandHazard({ ...combat, projectile: 'ETHER_BOMB' }), 'blast');
  assert.equal(wandHazard({ ...combat, infusion: { element: 'THERMITE', remaining: 1 } }), 'breach');
});
