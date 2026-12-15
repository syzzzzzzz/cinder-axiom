const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { DEPTH_PACTS, DEPTH_PACT_DEPTH, isDepthPact } = require('../.test-build/gameplay/Mutators');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { packDungeonGraph, unpackDungeonGraph } = require('../.test-build/game/DungeonStateGraph');
const { dungeonSaveTypes } = require('../.test-build/game/DungeonSaveTypes');

const SEED = 'PACT-SEED-01';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const lane = view => Buffer.from(view.buffer, view.byteOffset, view.byteLength);
const worldDigest = sim => sha(lane(sim.world.mat)) + ':' + sha(lane(sim.world.flags));

function start() {
  const sim = new SimulationEngine(1600, 960), wizard = new WizardLab();
  const d = new DungeonLab(sim, wizard, generateMacroTower, generateBossCathedral);
  d.start(SEED, { large: true });
  const structures = new GameStructures(sim);
  structures.bind(true);
  d.bindCombatNotifications();
  const lore = new LoreDirector();
  lore.startRun(d.run.seed); lore.next(); lore.enter(d.run.biomeId, 1);
  return { sim, wizard, d, structures, actorWake: new DungeonActorWake(), lore: lore.checkpoint(),
    options: {}, discoveries: [], paused: false, requestedIgnition: false };
}
function advance(f, ticks, each) {
  const { sim, structures, d, actorWake: wake } = f, until = sim.ticks + ticks;
  while (sim.ticks < until) {
    d.updateWindow();
    wake.begin(sim.world);
    for (const mob of d.enemies.audioTargets) if (!mob.dead) wake.enter(mob, sim.chunks);
    wake.enter(d.wizard.player, sim.chunks);
    wake.end();
    sim.step();
    structures.step(d.wizard.player, d.enemies.audioTargets);
    d.step();
    each?.(d);
  }
}
// The production route out of a floor: exit, shrine, pick a card, descend, rebind the new world.
// `undefined` leaves the pact offer untouched, `null` is an explicit skip.
function descend(f, pact) {
  const d = f.d, r = d.run, p = d.wizard.player;
  assert.ok(r.reachExit(p, d.wizard.wands.slots[0]?.rig !== undefined));
  assert.equal(r.state, 'rest');
  if (pact !== undefined) assert.ok(r.choosePact(pact));
  assert.ok(r.choose(0, p, d.wizard.wands));
  assert.ok(d.descend());
  f.structures.bind(true, true);
  assert.equal(r.state, 'playing');
}
function acidNearDrips(d) {
  const w = d.sim.world, nodes = d.tower.dripNodes;
  let n = 0;
  for (const node of nodes) for (let dy = 0; dy < 40; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = node.x + dx, y = node.y + dy;
    if (x >= 0 && y >= 0 && x < w.width && y < w.height && w.mat[y * w.width + x] === M.ACID) n++;
  }
  return n;
}
// Ticks until the mutator clock's next drip, plus a short settle so the acid is visible.
const untilDrip = f => { const c = f.d.effects.checkpoint(); return c.drip - c.age + 6; };
function blastRadius(f) {
  const { sim } = f, p = f.d.wizard.player, w = sim.world;
  const x = Math.floor(p.x + p.width / 2), y = Math.floor(p.y - 14);
  assert.equal(w.mat[y * w.width + x], M.AIR, 'open air above the spawn');
  sim.explosions.begin();
  sim.explosions.triggerExplosion(x, y, 10, 1);
  return sim.explosions.waveRadius;
}
const capture = f => storeDungeonFrame({ ...f, dungeon: f.d });

test('Depth 2 pact: skipping is the untouched baseline and no pact reshapes the floor', () => {
  const baseline = start();
  descend(baseline, undefined);
  assert.equal(baseline.d.run.floor, DEPTH_PACT_DEPTH);
  assert.equal(baseline.d.run.pact, null);
  assert.deepEqual(baseline.d.run.mutatorIds, []);
  const expected = worldDigest(baseline.sim);
  const skipped = start();
  descend(skipped, null);
  assert.equal(skipped.d.run.pact, null);
  assert.deepEqual(skipped.d.run.mutatorIds, []);
  assert.equal(worldDigest(skipped.sim), expected, 'skip must generate the same Depth 2');
  for (const pact of DEPTH_PACTS) {
    const f = start();
    descend(f, pact.id);
    assert.equal(f.d.run.pact, pact.id);
    assert.deepEqual(f.d.run.mutatorIds, [pact.id]);
    assert.equal(worldDigest(f.sim), expected, pact.id + ' changes rules, not generation');
  }
});

test('Acid rain pact: drips only on Depth 2, never on the floors above or below', () => {
  const f = start();
  assert.deepEqual(f.d.run.mutatorIds, []);
  const d = f.d, r = d.run;
  assert.ok(r.reachExit(d.wizard.player, true));
  assert.ok(r.choosePact('ACID_DRIP'));
  assert.equal(r.floor, 1);
  assert.deepEqual(r.mutatorIds, [], 'Depth 1 stays untouched while the shrine is open');
  assert.deepEqual(r.nextPlan().mutatorIds, ['ACID_DRIP']);
  assert.ok(r.choose(0, d.wizard.player, d.wizard.wands) && d.descend());
  f.structures.bind(true, true);
  assert.ok(d.tower.dripNodes.length > 0, 'the seed offers at least one drip vent');
  const toDrip = untilDrip(f);
  assert.ok(toDrip > 6 && toDrip <= 246, 'first drip within two to four seconds: ' + toDrip);
  let peak = acidNearDrips(d);
  advance(f, toDrip, lab => { peak = Math.max(peak, acidNearDrips(lab)); });
  assert.ok(peak > 0, 'acid must reach the drip columns');
  const baseline = start();
  descend(baseline, undefined);
  let quiet = 0;
  advance(baseline, toDrip, lab => { quiet = Math.max(quiet, acidNearDrips(lab)); });
  assert.equal(quiet, 0, 'the same seed without the pact stays dry');
  assert.ok(r.reachExit(d.wizard.player, true) && r.choose(0, d.wizard.player, d.wizard.wands) && r.descend());
  assert.equal(r.floor, DEPTH_PACT_DEPTH + 1);
  assert.equal(r.mutatorIds.some(isDepthPact), false, 'the pact ends with Depth 2');
});

test('Volatile pressure pact: Depth 2 explosions widen by a quarter, exactly once across a save', async () => {
  const baseline = start();
  descend(baseline, undefined);
  assert.equal(baseline.sim.explosions.radiusScale, 1);
  assert.equal(blastRadius(baseline), 10);
  const f = start();
  descend(f, 'VOLATILE_PRESSURE');
  assert.equal(f.sim.explosions.radiusScale, 1.25);
  assert.equal(f.sim.explosions.velocityScale, 1.3);
  const bytes = await capture(f);
  assert.equal(blastRadius(f), 13);
  const resumed = await restoreDungeonFrame(bytes);
  assert.equal(resumed.d.run.floor, DEPTH_PACT_DEPTH);
  assert.equal(resumed.d.run.pact, 'VOLATILE_PRESSURE');
  assert.deepEqual(resumed.d.run.mutatorIds, ['VOLATILE_PRESSURE']);
  assert.equal(resumed.sim.explosions.radiusScale, 1.25, 'restoring must not stack the pact');
  assert.equal(resumed.sim.explosions.velocityScale, 1.3);
  assert.equal(blastRadius(resumed), 13);
});

test('Acid rain pact: a Depth 2 checkpoint resumes the same drips without repeating one', async () => {
  const continuous = start();
  descend(continuous, 'ACID_DRIP');
  advance(continuous, 60);
  const toDrip = untilDrip(continuous);
  advance(continuous, toDrip);
  const expected = sha(await capture(continuous));
  const f = start();
  descend(f, 'ACID_DRIP');
  advance(f, 60);
  const saved = f.d.effects.checkpoint();
  const resumed = await restoreDungeonFrame(await capture(f));
  assert.equal(resumed.d.run.pact, 'ACID_DRIP');
  assert.deepEqual(resumed.d.run.mutatorIds, ['ACID_DRIP']);
  assert.deepEqual(resumed.d.effects.checkpoint(), saved, 'the drip clock resumes, it does not restart');
  assert.equal(untilDrip(resumed), toDrip, 'both runs reach the next drip at the same tick');
  let dripped = 0;
  advance(resumed, toDrip, lab => { dripped = Math.max(dripped, acidNearDrips(lab)); });
  assert.ok(dripped > 0, 'acid keeps falling after the resume');
  assert.equal(sha(await capture(resumed)), expected, 'resumed and continuous runs agree byte-for-byte');
});

test('The pact choice is part of the run checkpoint graph before the descent', () => {
  const f = start(), d = f.d, r = d.run;
  assert.equal(r.choosePact('ACID_DRIP'), false, 'no pact while Depth 1 is still playing');
  assert.ok(r.reachExit(d.wizard.player, true));
  assert.ok(r.choosePact('ACID_DRIP'));
  const refs = { sim: d.sim, w: d.sim.world };
  const roundTrip = run => {
    const graph = packDungeonGraph({ run }, dungeonSaveTypes, refs);
    return unpackDungeonGraph(graph.descriptor, graph.data, dungeonSaveTypes, refs).run;
  };
  const kept = roundTrip(r);
  assert.equal(kept.pact, 'ACID_DRIP');
  assert.deepEqual(kept.mutatorIds, []);
  assert.deepEqual(kept.nextPlan().mutatorIds, ['ACID_DRIP']);
  assert.ok(r.choosePact(null));
  const cleared = roundTrip(r);
  assert.equal(cleared.pact, null);
  assert.deepEqual(cleared.nextPlan().mutatorIds, []);
  const g = start();
  descend(g, 'ACID_DRIP');
  assert.ok(g.d.run.reachExit(g.d.wizard.player, true));
  assert.equal(g.d.run.choosePact('ACID_DRIP'), false, 'the Depth 2 drip offer is not reopened in a boss hall');
  assert.ok(g.d.run.choosePact('VOLATILE_PRESSURE'));
  assert.deepEqual(g.d.run.mutatorIds, ['ACID_DRIP']);
  assert.deepEqual(g.d.run.nextPlan().mutatorIds, ['VOLATILE_PRESSURE']);
});

test('D3: the same pressure pact reaches the Faraday annex, resumes once and ends before D4', async () => {
  const f = start();
  descend(f, 'ACID_DRIP');
  descend(f, 'VOLATILE_PRESSURE');
  const { d } = f;
  assert.equal(d.run.floor, 3);
  assert.ok(!d.boss && d.tower.grammar);
  assert.equal(f.sim.explosions.radiusScale, 1.25);
  d.wizard.player.reset(d.layout.exit.x, d.layout.exit.y);
  assert.ok(d.enter());
  f.structures.bind(true, true);
  assert.equal(d.tower.title, '法拉第熔核');
  assert.equal(f.sim.explosions.radiusScale, 1.25);
  assert.equal(f.sim.explosions.velocityScale, 1.3);
  advance(f, 1);
  const resumed = await restoreDungeonFrame(await capture(f));
  assert.equal(resumed.d.run.floor, 3);
  assert.equal(resumed.d.tower.title, d.tower.title);
  assert.equal(resumed.sim.explosions.radiusScale, 1.25);
  assert.deepEqual(resumed.d.effects.checkpoint(), d.effects.checkpoint());
  descend(resumed, 'PERPETUAL_DARKNESS');
  assert.equal(resumed.d.run.floor, 4);
  assert.ok(resumed.d.boss);
  assert.equal(resumed.d.ambient, .04);
  assert.equal(resumed.sim.explosions.radiusScale, 1);
  assert.deepEqual(resumed.d.run.mutatorIds, ['PERPETUAL_DARKNESS']);
});

test('D5: editing an abyss offer never commits the player to descending; skip clears the seed', () => {
  const f = start(), { d } = f, r = d.run;
  d.jumpToBoss();
  const seeded = r.nextPlan();
  assert.equal(seeded.mutatorIds.length, 1);
  assert.ok(r.reachExit(d.wizard.player));
  assert.ok(r.choosePact('VOLATILE_PRESSURE'));
  assert.equal(r.state, 'choice');
  assert.equal(r.floor, 4);
  assert.deepEqual(r.mutatorIds, []);
  assert.deepEqual(r.nextPlan().mutatorIds, ['VOLATILE_PRESSURE']);
  assert.ok(d.finishStandard());
  assert.equal(r.state, 'victory');
  assert.deepEqual(r.nextPlan(), seeded);
  assert.ok(!r.choosePact(null) && !d.enterAbyss());
  d.jumpToBoss();
  assert.ok(r.reachExit(d.wizard.player));
  assert.ok(r.choosePact(null));
  assert.ok(d.enterAbyss());
  assert.equal(r.floor, 5);
  assert.deepEqual(r.mutatorIds, []);
  assert.equal(f.sim.chemistry.ambientTemperature, 20);
});

test('D6: two distinct seeded mutations, toggles and FIFO replacement survive the production checkpoint', async () => {
  const f = start(), { d } = f, r = d.run;
  d.jumpToBoss();
  assert.ok(r.reachExit(d.wizard.player));
  assert.ok(r.choosePact('VOLATILE_PRESSURE'));
  assert.ok(d.enterAbyss());
  assert.deepEqual(r.mutatorIds, ['VOLATILE_PRESSURE']);
  assert.equal(f.sim.explosions.radiusScale, 1.25);
  assert.ok(r.reachExit(d.wizard.player, true));
  const offers = r.pactOffers, seeded = r.nextPlan();
  assert.equal(offers.length, 3);
  assert.deepEqual(seeded.mutatorIds, offers.slice(0, 2));
  assert.equal(r.choosePact('unknown'), false);
  assert.deepEqual(r.nextPlan(), seeded);
  assert.ok(r.choosePact(offers[2]));
  assert.deepEqual(r.nextPlan().mutatorIds, offers.slice(1));
  assert.ok(r.choosePact(offers[1]));
  assert.deepEqual(r.nextPlan().mutatorIds, [offers[2]]);
  assert.ok(r.choosePact(null));
  assert.deepEqual(r.nextPlan().mutatorIds, []);
  assert.deepEqual(r.pactOffers, offers);
  assert.ok(r.choosePact('PERPETUAL_DARKNESS') && r.choosePact('VOLATILE_PRESSURE'));
  assert.ok(d.choose(0) && d.descend());
  f.structures.bind(true, true);
  advance(f, 2);
  const resumed = await restoreDungeonFrame(await capture(f));
  assert.equal(resumed.d.run.floor, 6);
  assert.deepEqual(resumed.d.run.mutatorIds, ['PERPETUAL_DARKNESS', 'VOLATILE_PRESSURE']);
  assert.equal(resumed.d.ambient, .04);
  assert.equal(resumed.sim.explosions.radiusScale, 1.25);
  assert.equal(resumed.sim.explosions.velocityScale, 1.3);
  assert.equal(resumed.d.effects.checkpoint().age, 2);
  assert.ok(!resumed.d.run.choosePact(null));
  descend(resumed, null);
  assert.equal(resumed.d.run.floor, 7);
  assert.deepEqual(resumed.d.run.mutatorIds, []);
  assert.equal(resumed.sim.explosions.radiusScale, 1);
  assert.ok(resumed.d.ambient > .04);
  const forecast = resumed.d.run.nextPlan().mutatorIds;
  assert.equal(new Set(forecast).size,2);
  descend(resumed, undefined);
  assert.equal(resumed.d.run.floor,8);
  assert.equal(resumed.d.tower.native.id,'pressurized_brine_trench');
  const gate = resumed.d.layout.exit;
  resumed.d.wizard.player.reset(gate.x,gate.y);
  assert.ok(resumed.d.enter());
  assert.equal(resumed.d.tower.title,'裂变环室');
  assert.equal(resumed.d.boss.variantId,'crucible_fission_corona');
  assert.deepEqual(resumed.d.run.mutatorIds,forecast);
  assert.equal(resumed.d.ambient === .04,forecast.includes('PERPETUAL_DARKNESS'));
  assert.equal(resumed.sim.explosions.radiusScale,forecast.includes('VOLATILE_PRESSURE') ? 1.25 : 1);
  assert.equal(resumed.sim.chemistry.ambientTemperature,20,'arena is protected from auto-freezing');
});

test('Old D6 graph without a pinned forecast keeps its single seeded effect until exit', () => {
  const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
  const r = new RoguelikeRun();
  r.start(SEED, { large: true });
  r.floor = 6; // Legacy saves did not pin defaults in overrides.
  r.restoreLegacyPacts(false);
  assert.deepEqual(r.mutatorIds, ['PERPETUAL_DARKNESS']);
  assert.equal(new Set(r.nextPlan().mutatorIds).size, 2);
  r.jumpToDepth(8, undefined, ['PERPETUAL_DARKNESS', 'VOLATILE_PRESSURE']);
  r.restoreLegacyPacts(true);
  assert.deepEqual(r.mutatorIds, ['PERPETUAL_DARKNESS'], 'do not invent a pressure pact in an old annex');
});
