const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const { reachableVaultEntrance } = require('../.test-build/gameplay/DungeonVaultPlacement');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { AIR } = require('../.test-build/core/materials');

test('production 1600×960 floor keeps main exit reachable and adds a physically sealed side vault', () => {
  const s = new SimulationEngine();
  const t = generateMacroTower(s, 'PHASE15-SIDEVAULT', 2, 'MINES', [], false);
  assert.equal(s.world.width, 1600);
  assert.ok(t.validation.valid && t.validation.criticalPathReachable);
  const v = t.vault;
  assert.ok(v && !v.open);
  assert.ok(!t.chests.some(p => p.x === v.reward.x && p.y === v.reward.y));
  assert.notEqual(s.world.mat[(v.y + 25) * s.world.width + v.x + 49], AIR);
  let entrance = false;
  const checked = validateDungeonMap(s.world, t, p => { entrance = reachableVaultEntrance(p, v); });
  assert.ok(checked.valid && checked.secretRoomSealed && entrance);
  assert.equal(v.kind, 'THERMAL');
  const dungeon = new DungeonLab(s, new WizardLab(), () => t);
  dungeon.jump(2, 'MINES', []);
  const player = dungeon.wizard.player;
  const original = t.chests.length;
  player.reset(v.x + 8, v.y + 32);
  assert.equal(dungeon.enter(), true, 'E uses the finite stock at the physical side room');
  assert.equal(v.open, false);
  s.setActiveWindow(v.x - 48, v.y - 72, v.x + 144, v.y + 96);
  for (let tick = 0; tick < 45; tick++) { s.step(); dungeon.step(); }
  assert.ok(v.open, 'the released sample actuates the in-world controller');
  assert.equal(t.chests.length, original + 1);
  assert.deepEqual(t.chests.at(-1), v.reward);
  dungeon.step();
  assert.equal(t.chests.length, original + 1);
});
