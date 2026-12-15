const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { RELOAD_TICKS, addPart } = require('../.test-build/gameplay/PartsInventory');
const C = require('../.test-build/gameplay/PartsCodex');
const R = require('../.test-build/gameplay/DungeonRigging');
const { storeDungeonFrame, captureDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { GameStructures } = require('../.test-build/game/GameStructures');

function lab() {
  const d = new DungeonLab(new SimulationEngine(120,90), new WizardLab());
  d.start('MODULAR-ROUNDTRIP');
  const w = d.sim.world;
  for (let y = 1; y < 75; y++) for (let x = 1; x < 119; x++) w.set(x, y, M.AIR, true);
  for (let x = 1; x < 119; x++) w.set(x, 52, M.STONE, true);
  const wands = d.wizard.wands;
  wands.startRigKit();
  d.enemies.reset([]);
  d.layout.spawn = { x: 16, y: 40 };
  d.wizard.player.reset(16, 40);
  return d;
}

test('safe-point authority, pending quick-swap, structural lock and portable exception', () => {
  const d = lab(), box = R.toolbox(d), w = d.wizard.wands;
  for (const part of ['rail', 'electrode', 'delay', 'brine']) assert.ok(addPart(box, part));
  assert.ok(R.nearbyStation(d));
  assert.ok(R.changeAtBench(d, 0, 'COUPLER', 'delay'));
  assert.ok(R.changeAtBench(d, 0, 'COUPLER', 'direct'));
  d.wizard.player.reset(67,40);
  assert.equal(R.canBuild(d), false);
  for (const [slot, id] of [['CHASSIS','rail'], ['FIELD_MOD','electrode'], ['COUPLER','delay']]) {
    assert.equal(R.changeAtBench(d, 0, slot, id), false);
  }
  assert.deepEqual(w.slots[0].rig, BASE_RIG);
  assert.ok(R.beginReload(d, 'oil'));
  for(let i=0;i<RELOAD_TICKS-1;i++) R.stepRigging(d);
  assert.equal(w.slots[0].rig.PAYLOAD, 'empty');
  R.stepRigging(d);
  assert.equal(w.slots[0].rig.PAYLOAD, 'oil');
  assert.equal(w.casts, 0);
  const n = m => d.sim.world.mat.reduce((v, q) => v + (q === m), 0);
  const oil = n(M.OIL);
  d.sim.world.set(92,45,M.STONE,true);
  w.step(d.sim, 67,45, 92,45, true);
  for(let i=0;i<14;i++) w.step(d.sim,67,45,92,45,false);
  assert.ok(n(M.OIL) > oil || n(M.FIRE) > 0, 'a play-world oil cartridge changes physical cells');
  assert.ok(R.beginReload(d, 'brine'));
  for(let i=0;i<RELOAD_TICKS;i++) R.stepRigging(d);
  w.slots[0].cooldown = 0;
  const brine = n(M.BRINE);
  w.step(d.sim, 67,45,92,45,true);
  for(let i=0;i<14;i++) w.step(d.sim,67,45,92,45,false);
  assert.ok(n(M.BRINE) > brine, 'the next magazine really deposits brine');
  d.run.ascension.owned.push('portable-welder');
  assert.ok(R.changeAtBench(d, 0, 'CHASSIS', 'rail'));
  assert.ok(R.changeAtBench(d, 0, 'FIELD_MOD', 'electrode'));
  assert.ok(R.changeAtBench(d, 0, 'COUPLER', 'delay'));
  d.run.ascension.owned.length = 0;
  d.run.state = 'rest';
  assert.ok(R.changeAtBench(d, 0, 'COUPLER', 'direct'));
  assert.equal(R.changeAtBench(d, 1, 'CHASSIS', 'rail'), false, 'cannot mount the same physical piece twice');
});

test('mid-floor station requires a cleared site and can reassemble; refill removes exactly the loaded aliquot', () => {
  const d = lab(), w = d.sim.world, item = d.wizard.wands.slots[0];
  d.tower = { ...d.layout, riggingStation:{x:65,y:46}, encounters:[{x:78,y:46}], chests:[] };
  d.wizard.player.reset(65,40);
  assert.equal(R.canBuild(d), false);
  d.tower.encounters[0].cleared = true;
  assert.ok(R.canBuild(d));
  assert.ok(R.changeAtBench(d, 0, 'PAYLOAD', 'oil'));
  for(let y=47;y<51;y++) for(let x=74;x<80;x++) w.set(x,y,M.OIL,true);
  const before = w.mat.filter(q => q === M.OIL).length;
  const filled = R.fillCartridge(d);
  assert.ok(filled > 0 && filled <= 24);
  assert.equal(w.mat.filter(q => q === M.OIL).length, before - filled);
  assert.equal(d.wizard.wands.slots[0].aliquot, filled);
  assert.equal(item.aliquot, 0);
  assert.equal(R.changeAtBench(d, 0, 'PAYLOAD', 'empty'), false, 'loaded fluid cannot disappear on swap');
});

test('discovery is not banking; recipe persistence is atomically ownership-checked', () => {
  const prior = globalThis.localStorage, data = new Map();
  globalThis.localStorage = { getItem: k => data.get(k) ?? null, setItem: (k,v) => data.set(k,v) };
  try {
    const d = lab(), box = R.toolbox(d), w = d.wizard.wands;
    assert.ok(R.obtainPart(d, 'rail', 24, 47));
    assert.deepEqual(C.readPartsArchive().known, []);
    d.run.state = 'rest';
    R.settleParts(d);
    assert.deepEqual(C.readPartsArchive().known, ['rail']);
    assert.ok(C.choosePart(0, [], 'MAGNETIC') === 'rail');
    assert.ok(R.changeAtBench(d, 0, 'CHASSIS', 'rail'));
    assert.ok(R.saveMountedRig(d,0,'沿水导轨'));
    const fresh = lab();
    assert.equal(R.restoreRigRecipe(fresh,0,'沿水导轨'), false);
    assert.deepEqual(fresh.wizard.wands.slots[0].rig, BASE_RIG);
    assert.ok(addPart(R.toolbox(fresh),'rail'));
    fresh.wizard.player.reset(67,40);
    assert.equal(R.restoreRigRecipe(fresh,0,'沿水导轨'), false);
    fresh.run.state = 'rest';
    assert.ok(R.restoreRigRecipe(fresh,0,'沿水导轨'));
    assert.deepEqual(fresh.wizard.wands.slots[0].rig,w.slots[0].rig);
  } finally { globalThis.localStorage = prior; }
});

test('PHS3 restores in-flight cartridge swap, ground part identity, ownership and discovered parts', async () => {
  const d = lab(), g = new GameStructures(d.sim), lore = new LoreDirector();
  lore.startRun(d.run.seed);
  d.wizard.player.reset(65,40);
  assert.ok(R.obtainPart(d,'rail',65,46));
  d.gear.items.push({ kind:'part', part:'electrode', beacon:true, x:75, y:46, price:0 });
  assert.ok(R.beginReload(d,'oil'));
  for (let i=0;i<9;i++) R.stepRigging(d);
  g.bind(true);
  const bytes = await storeDungeonFrame({
    dungeon:d, structures:g, actorWake:new DungeonActorWake(), lore:lore.checkpoint(), options:{},
    discoveries:[], paused:false, requestedIgnition:false,
  });
  const restored = (await restoreDungeonFrame(bytes)).d;
  assert.deepEqual(restored.run.parts,d.run.parts);
  assert.deepEqual(restored.gear.items.at(-1),d.gear.items.at(-1));
  for (let i=9;i<RELOAD_TICKS;i++) R.stepRigging(restored);
  assert.equal(restored.wizard.wands.slots[0].rig.PAYLOAD,'oil');
});

test('a transferred autosave owns its buffers and encodes exactly the captured tick', async () => {
  const { encodeDungeonFrame } = require('../.test-build/game/DungeonFrameEncoding');
  const d = lab(), g = new GameStructures(d.sim), lore = new LoreDirector();
  lore.startRun(d.run.seed);
  g.bind(true);
  const input = { dungeon:d, structures:g, actorWake:new DungeonActorWake(), lore:lore.checkpoint(), options:{},
    discoveries:[], paused:false, requestedIgnition:false };
  const expected = await storeDungeonFrame(input);
  const frame = captureDungeonFrame(input, true);
  const transfer = frame.kernel.sections.map(s => s.bytes.buffer);
  transfer.push(frame.graph.descriptor.buffer, frame.graph.data.buffer);
  const copy = structuredClone(frame, { transfer });
  assert.equal(frame.graph.descriptor.byteLength, 0);
  assert.equal(d.sim.world.mat.length, d.sim.world.size);
  d.sim.world.set(32, 42, M.WATER);
  d.sim.step();
  const actual = await encodeDungeonFrame(copy);
  assert.deepEqual(actual, expected);
  const restored = await restoreDungeonFrame(actual);
  assert.equal(restored.sim.ticks, d.sim.ticks - 1);
  assert.equal(restored.sim.world.mat[42 * restored.sim.world.width + 32], M.AIR);
});
