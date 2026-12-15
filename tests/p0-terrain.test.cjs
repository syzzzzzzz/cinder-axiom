const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { hardness, FOUNDATION, CRACKED } = require('../.test-build/core/TerrainHardness');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Wands } = require('../.test-build/gameplay/Wands');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { reinforce, reinforceDungeon } = require('../.test-build/gameplay/DungeonFoundations');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { PhysicalVault } = require('../.test-build/gameplay/PhysicalVault');

function rect(w, x, y, width, height, m) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) w.set(i, j, m);
}
function room() {
  // Exercise the old large-world stone chip path, not just the lab-sized blast rule.
  const s = new SimulationEngine(512, 80), w = s.world, wand = new Wands(), g = new GameStructures(s);
  rect(w, 56, 0, 4, 80, M.STONE);
  rect(w, 0, 56, 56, 4, M.STONE);
  s.setActiveWindow(0, 0, 88, 79);
  wand.startAbyssKit();
  g.bind(true);
  return { s, w, wand, g };
}
function shoot(wand, s, down, repeat = 1) {
  for (let i = 0; i < repeat + 12; i++)
    wand.step(s, 32, 32, down ? 32 : 88, down ? 76 : 32, i < repeat);
}

test('P0: live primary salvos and amplified secondary blasts leave the 4 px stone shell intact', () => {
  for (const projectile of ['SPARK_BOLT', 'FIREBALL', 'CHAIN_LIGHTNING', 'OIL_FLASK', 'WATER_FLASK']) {
    const { s, w, wand, g } = room();
    if (projectile === 'OIL_FLASK') wand.startRunKit('oil');
    if (projectile === 'WATER_FLASK') wand.startRunKit('storm');
    if (projectile === 'FIREBALL') wand.configure(0, 'NONE', projectile);
    if (projectile === 'CHAIN_LIGHTNING') {
      wand.configure(0, 'NONE', projectile);
      wand.setAmplifier(0, 'OVERHEAT');
    }
    assert.equal(wand.slots[0].projectile, projectile);
    const near = [], original = w.mat.slice();
    s.explosions.onImpact = (kind, x, y) => { if (kind === 'blast') near.push([x, y]); };
    for (let i = 0; i < 180; i++) {
      const down = i >= 90;
      wand.step(s, 32, 32, down ? 32 : 88, down ? 76 : 32, true);
      s.step();
      g.step();
    }
    assert.ok(wand.casts >= 5, projectile);
    if (projectile === 'FIREBALL' || projectile === 'CHAIN_LIGHTNING') {
      assert.ok(near.some(([x]) => x === 55) && near.some(([, y]) => y === 55), projectile);
    }
    for (let i = 0; i < w.size; i++) if (original[i] === M.STONE) assert.equal(w.mat[i], M.STONE, projectile);
    assert.equal(g.support.collapseCount, 0);
    console.log({ projectile, casts: wand.casts, blasts: near.length, stoneLoss: 0 });
  }
});

test('P0: only the incident side lights; spark ignites props and chips pre-cracked stone, never fresh rock', () => {
  for (const m of [M.WOOD, M.OIL]) {
    const { s, w, wand } = room();
    w.set(55, 32, m);
    shoot(wand, s, false);
    assert.ok(w.flags[32 * w.width + 55] & M.BURNING);
  }
  const { s, w, wand } = room();
  s.registerWeakPoint(56, 32, 1, 1);
  const i = 32 * w.width + 56;
  assert.equal(hardness(w, i), 'fragile');
  assert.equal(hardness(w, i + 1), 'masonry');
  shoot(wand, s, false, 60);
  assert.notEqual(w.mat[i], M.STONE);
  assert.equal(w.mat[i + 1], M.STONE);
  assert.equal(w.flags[i] & CRACKED, 0);
  rect(w, 56, 0, 4, 80, M.AIR);
  rect(w, 56, 0, 1, 80, M.STONE);
  rect(w, 57, 0, 1, 80, M.WOOD);
  wand.restock();
  wand.configure(0, 'NONE', 'FIREBALL');
  shoot(wand, s, false);
  assert.ok(w.mat.includes(M.FIRE));
  for (let y = 0; y < 80; y++) {
    assert.equal(w.mat[y * w.width + 57], M.WOOD);
    assert.equal(w.flags[y * w.width + 57] & M.BURNING, 0);
  }
});

test('P0: a primed oil burst keeps its punch; demolition and mining still cut unreinforced walls', () => {
  const { s, w, wand } = room();
  wand.startRunKit('oil');
  wand.select(1);
  rect(w, 55, 30, 1, 6, M.OIL);
  shoot(wand, s, false);
  assert.equal(s.explosions.radiusPeak, 14);
  for (let y = 26; y < 40; y++) assert.equal(w.mat[y * w.width + 56], M.STONE);
  s.explodeFromSpell(55, 32, 16, 2);
  assert.notEqual(w.mat[32 * w.width + 56], M.STONE);
  wand.startAbyssKit();
  wand.select(1);
  reinforce(w, 58, 53, 1, 5);
  wand.step(s, 32, 54, 80, 54, true);
  assert.deepEqual([...w.mat.slice(54 * w.width + 56, 54 * w.width + 60)], [M.AIR, M.AIR, M.STONE, M.STONE]);
});

test('P0: generated AUDIT-PLAIN spawn, exit and vault are anchored; intentional seals are still weak', () => {
  const s = new SimulationEngine();
  const t = generateMacroTower(s, 'AUDIT-PLAIN', 1, 'CORROSIVE', [], false), w = s.world;
  const protectedAt = (x, y) => {
    const i = y * w.width + x, m = w.mat[i];
    assert.equal(hardness(w, i), 'foundation');
    assert.equal(s.particles.lift(i, 1, 0), false);
    s.explodeFromSpell(x, y, 24, 3);
    assert.equal(w.mat[i], m);
  };
  protectedAt(t.spawn.x + 3, t.spawn.y + 12);
  protectedAt(t.exit.x + 8, t.exit.y + t.exit.height);
  assert.ok(t.vault);
  protectedAt(t.vault.x + 90, t.vault.y + 44);
  protectedAt(t.vault.x + 93, t.vault.y + 16);
  assert.equal(hardness(w, (t.secretWall.y + 10) * w.width + t.secretWall.x), 'fragile');
  for (const b of t.weakPoints) assert.equal(w.flags[b.y * w.width + b.x] & FOUNDATION, 0);
});

test('P0: fracture spreading stops at the altar and a thermal vault still opens by cutting the tenon', () => {
  const s = new SimulationEngine(160, 96), w = s.world;
  rect(w, 90, 4, 30, 8, M.CRYSTAL);
  reinforce(w, 95, 4, 2, 8);
  assert.ok(s.explosions.shatter(93, 7, 18) > 0);
  assert.equal(w.mat[7 * w.width + 95], M.CRYSTAL);
  assert.equal(w.mat[7 * w.width + 97], M.CRYSTAL);
  const gate = new PhysicalVault(12, 12, 'THERMAL');
  gate.stamp(w);
  assert.equal(hardness(w, 48 * w.width + 21), 'fragile');
  s.explodeFromSpell(21, 49, 5, 2);
  s.step();
  assert.ok(gate.step(s));
});

test('P0: legacy migration never fills holes; PHS3 round-trip preserves both flags; new material resets them', async () => {
  const s = new SimulationEngine(160, 80), w = s.world, g = new GameStructures(s);
  rect(w, 10, 40, 136, 6, M.STONE);
  w.set(40, 40, M.AIR);
  w.set(42, 40, M.ICE);
  w.temp[40 * w.width + 42] = -36;
  const before = w.mat.slice(), temp = w.temp.slice();
  const d = { spawn: { x: 40, y: 28 }, exit: { x: 104, y: 24, width: 16, height: 16 },
    secretWall: { x: 85, y: 40, width: 6, height: 6, side: 1 } };
  reinforceDungeon(w, d, true);
  assert.deepEqual(w.mat, before);
  assert.deepEqual(w.temp, temp);
  const i = w.width * 40 + 40;
  assert.equal(w.flags[i], 0);
  assert.ok(w.flags[i + 1] & FOUNDATION);
  assert.ok(w.flags[i + 2] & FOUNDATION);
  assert.ok(w.flags[i + 45] & CRACKED);
  g.bind(true);
  const { sim } = await loadCheckpoint(await saveCheckpoint(s, g));
  assert.deepEqual(sim.world.flags, w.flags);
  for (const x of [41, 42, 85]) {
    sim.world.set(x, 40, M.WATER);
    assert.equal(sim.world.flags[40 * w.width + x], 0);
  }
});
