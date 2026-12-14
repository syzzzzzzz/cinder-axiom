const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { saveCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { pocketBottleState } = require('../.test-build/gameplay/PocketBottle');
const { factoryDose } = require('../.test-build/gameplay/PocketBottlePhysics');
const M = require('../.test-build/core/materials');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function start() {
  const s = new SimulationEngine(), g = new GameStructures(s), d = new DungeonLab(s, new WizardLab());
  d.start('COLD-ROGUE-SEED');
  g.bind(true);
  const lore = new LoreDirector();
  lore.startRun(d.run.seed); lore.next(); lore.enter('MINES', 1);
  return { sim: s, structures: g, d, actorWake: new DungeonActorWake(), lore: lore.checkpoint(),
    options: {}, discoveries: [], paused: false, requestedIgnition: false };
}
function advance(f, until) {
  const { sim, structures, d, actorWake: wake } = f;
  while (sim.ticks < until) {
    d.updateWindow();
    wake.begin(sim.world);
    for (const mob of d.enemies.audioTargets) if (!mob.dead) wake.enter(mob, sim.chunks);
    wake.enter(d.wizard.player, sim.chunks);
    wake.end();
    sim.step();
    structures.step(d.wizard.player, d.enemies.audioTargets);
    d.step();
  }
}
function arrange(f) {
  const d = f.d, p = d.wizard.player, w = d.wizard.wands;
  advance(f, 8);
  assert.ok(p.growHealth(16));
  assert.ok(p.hurt(12, '落石'));
  p.reinforceShell();
  p.resources.pressure = 38;
  assert.ok(w.installProgram(0, ['ON_TIMER', 'SPARK_BOLT', 'REVERSE', 'BRINE_ORB']));
  d.wizard.aimX = p.x + 45;
  d.wizard.aimY = p.y + 4;
  d.wizard.fireTap = true;
  pocketBottleState(d).held = factoryDose(M.MERCURY).slice(0, 11);
  advance(f, 10);
  assert.ok(w.programs.active.length > 0);
  assert.equal(pocketBottleState(d).held.length, 11);
  return f;
}
const capture = f => storeDungeonFrame({ ...f, dungeon: f.d });
async function main() {
  const [mode, file] = process.argv.slice(2);
  if (mode === 'save') {
    const f = arrange(start()), bytes = await capture(f);
    fs.writeFileSync(file, bytes);
    console.log(JSON.stringify({ mode, tick: f.sim.ticks, bytes: bytes.length, activeProgram: true, bottle: 11 }));
    return;
  }
  const f = mode === 'resume' ? await restoreDungeonFrame(fs.readFileSync(file)) : arrange(start());
  if (mode === 'resume') {
    assert.equal(f.sim.ticks, 10);
    assert.equal(f.d.wizard.wands.programs.active.length, 1);
    const p = f.d.wizard.player;
    assert.equal(p.maxHp, 116);
    assert.ok(p.resources.wound > 0 && p.resources.wounds.length === 1);
    assert.equal(p.resources.shell, 24);
    assert.ok(p.resources.pressure >= 38 && p.resources.pressure < 42);
    assert.equal(pocketBottleState(f.d).held.length, 11);
    assert.ok(f.lore.seen.includes('START') && f.lore.queue.every(v => v.id !== 'START'));
    console.log(JSON.stringify({ mode, restoredTick: f.sim.ticks, preSteps: 0, inputHistory: 0,
      activeProgram: true, bottle: 11, loreNotReplayed: true, aliveResources: p.resources }));
  }
  advance(f, 43);
  const host = await capture(f), kernel = await saveCheckpoint(f.sim, f.structures, {}, true);
  console.log(JSON.stringify({ tick: f.sim.ticks, host: digest(host), kernel: digest(kernel),
    wandActions: f.d.wizard.wands.programs.sequence, remainingTriggers: f.d.wizard.wands.programs.pending }));
}
main().catch(e => { console.error(e); process.exitCode = 1; });
