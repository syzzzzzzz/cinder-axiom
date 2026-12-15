const test = require('node:test');
const a = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { generatePhysicalBossHall } = require('../.test-build/gameplay/PhysicalBossHall');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');

function scanPose(w, x, y) {
  for (let j = 0; j < 12; j++) for (let i = 0; i < 6; i++) {
    a.equal(w.mat[(y + j) * w.width + x + i], M.AIR, 'body ' + [x, y, i, j]);
  }
  for (let i = 0; i < 6; i++) {
    const m = w.mat[(y + 12) * w.width + x + i];
    a.ok(m !== M.AIR && m !== M.SPARK && M.phase[m] === M.SOLID, 'foot ' + [x, y, i]);
  }
}

function scanRunway(w, p) {
  for (let dx = -28; dx <= 28; dx++) {
    scanPose(w, p.x + dx, p.y);
    for (let j = 1; j <= 10; j++) for (let i = 0; i < 6; i++) {
      a.equal(w.mat[(p.y - j) * w.width + p.x + dx + i], M.AIR, 'head ' + [p.x, p.y, dx, i, j]);
    }
  }
}

function scanPortal(w, p) {
  const x = Math.floor(p.x + p.width / 2) - 3, y = p.y + p.height - 12;
  for (let i = -8; i <= 8; i++) scanPose(w, x + i, y);
  a.ok(x + 6 > p.x && x < p.x + p.width && y + 12 > p.y && y < p.y + p.height);
}

function startAuditDungeon(s) {
  // Validate the live host scene, including chemistry fixtures written *after* map validation.
  const run = new DungeonLab(s, new WizardLab(), generateMacroTower, generateBossCathedral);
  run.start('AUDIT-PLAIN', { large: true, biomeId: 'CORROSIVE' });
  a.equal(run.run.biomeId, 'CORROSIVE');
  a.equal(run.run.floor, 1);
  return run.tower;
}

test('first-hour landings: actual audit seed and all habitats land on clear, level support', () => {
  const s = new SimulationEngine(1600, 960);
  for (const [seed, id, depth] of [
    ['AUDIT-PLAIN', 'CORROSIVE', 1], ['TOUR-9B', 'FLOODED', 1], ['first-hour-mine', 'MINES', 1],
    ['first-hour-forge', 'FOUNDRY', 2], ['first-hour-vault', 'FROZEN_VAULT', 3],
    ['first-hour-crystal', 'CRYSTAL_HALL', 5], ['first-hour-abyss', 'CORROSIVE', 8],
  ]) {
    const d = seed === 'AUDIT-PLAIN' ? startAuditDungeon(s) : generateMacroTower(s, seed, depth, id);
    scanRunway(s.world, d.spawn);
    scanPortal(s.world, d.exit);
    a.equal(d.validation.landing.exitStandable, true);
    a.equal(d.validation.landing.spawn.valid, true);
    a.equal(d.validation.criticalPathReachable, true);
    console.log(JSON.stringify({ seed, id, depth, spawn: d.spawn, exit: d.exit, landing: d.validation.landing }));
  }
});

test('map validator rejects a blocked runway and an exit with no real floor', () => {
  const s = new SimulationEngine(1600, 960);
  const d = generateMacroTower(s, 'AUDIT-PLAIN', 1, 'CORROSIVE');
  const { world: w } = s, p = d.spawn;
  const obstacle = [p.x + 10, p.y + 5];
  w.set(...obstacle, M.STONE);
  let report = validateDungeonMap(w, d);
  a.equal(report.landing.spawn.valid, false);
  a.equal(report.spawnSafe, false);
  a.equal(report.valid, false);
  w.set(...obstacle, M.AIR);
  const e = d.exit, center = e.x + e.width / 2;
  for (let dx = -13; dx <= 13; dx++) w.set(center + dx, e.y + e.height, M.AIR);
  report = validateDungeonMap(w, d);
  a.equal(report.landing.spawn.valid, true);
  a.equal(report.landing.exitStandable, false);
  a.equal(report.valid, false);
});

test('both scripted bosses provide the same lobby runway and adjacent footing on both real portals', () => {
  const s = new SimulationEngine(1600, 960);
  for (const create of [generateBossCathedral, generatePhysicalBossHall]) {
    const d = create(s, 'AUDIT-PLAIN');
    scanRunway(s.world, d.spawn);
    for (const p of Object.values(d.cathedral.portals)) scanPortal(s.world, p);
  }
});
