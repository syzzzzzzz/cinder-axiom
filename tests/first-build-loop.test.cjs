const test = require('node:test');
const assert = require('node:assert/strict');
const { observationCode } = require('../.test-build/core/PhysicalObservations');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { QUICK_PROGRAMS, WandPrograms, previewProgram } = require('../.test-build/gameplay/WandProgram');
const { canBuild } = require('../.test-build/gameplay/DungeonRigging');

test('first standard camp keeps the part and unlocks a programmable third slot exactly once', () => {
  const d = new DungeonLab(new SimulationEngine(240, 120), new WizardLab());
  d.start('APPRENTICE');
  d.run.large = true;
  const { wands, player } = d.wizard;
  wands.startRigKit();
  const x = Math.round(player.x + 25), y = Math.round(player.y + 9);
  const opening = { x, y };
  d.tower = { ...d.layout, riggingStation: { x, y }, encounters: [opening, { x: x + 60, y }] };
  d.enemies.reset([{ kind: 'OIL_SLIME', encounter: 0, x, y: y - 7 }]);
  d.gear.items.length = 0;
  const frames = wands.slots.slice();
  assert.equal(wands.installProgram(0, QUICK_PROGRAMS.arc), false);
  assert.equal(wands.installProgram(1, QUICK_PROGRAMS.ember), false);
  d.enemies.targets[0].hurt(5000, 'SPARK_BOLT');
  for (let i = 0; i < 4; i++) d.step();
  assert.equal(opening.cleared, true);
  assert.deepEqual(d.gear.items.filter(x => x.beacon).map(x => x.kind).sort(), ['part', 'wand']);
  const loot = d.gear.items.find(q => q.kind === 'wand');
  player.x = loot.x - 3; player.y = loot.y - 6;
  assert.ok(d.gear.collect());
  assert.equal(wands.selected, 2);
  assert.deepEqual(wands.slots.slice(0, 2), frames);
  assert.equal(wands.slots[2].program, undefined);
  assert.ok(canBuild(d));
  assert.ok(wands.installProgram(2, QUICK_PROGRAMS.arc));
  assert.deepEqual(wands.slots[2].program, QUICK_PROGRAMS.arc);
});

test('quick programs execute real, distinct payloads without carving stone', () => {
  for (const [id, cards] of Object.entries(QUICK_PROGRAMS)) {
    const sim = new SimulationEngine(144, 72), q = new WandPrograms(), seen = [];
    for (let y = 10; y < 62; y++) sim.world.set(53, y, M.STONE);
    const mat = id === 'arc' ? M.BRINE : M.OIL;
    for (let x = 44; x < 53; x++) for (let y = 33; y <= 45; y++) sim.world.set(x, y, mat);
    q.onAction = (event, result) => seen.push({ ...result, tick: event.tick });
    assert.ok(previewProgram(cards).ok && q.launch(cards, 20, 32, 0));
    for (let i = 0; i < 20; i++) q.step(sim);
    if (id === 'arc') {
      assert.ok(seen.some(v => v.card === 'ELECTRODE_PAIR' && v.current > 0), JSON.stringify(seen));
    } else {
      assert.ok(seen.some(v => v.tick === 12 && v.placed > 0), JSON.stringify(seen));
      assert.ok(sim.world.mat.includes(M.FIRE));
      let ignited = 0;
      for (let k = 0; k < 24; k++) {
        sim.step();
        sim.world.observations.forEach((ring, i) => {
          if (ring.kinds[i] === observationCode.oilIgnited) ignited++;
        });
      }
      assert.ok(ignited > 0, 'The ember must actually ignite oil in the solver');
    }
    for (let y = 10; y < 62; y++) assert.equal(sim.world.mat[y * sim.world.width + 53], M.STONE);
  }
});
