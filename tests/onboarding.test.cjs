const test = require('node:test');
const a = require('node:assert/strict');
const { FirstDescent, GuidePreference, guideText, GUIDE_KEY } = require('../.test-build/gameplay/FirstDescent');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { CASK_X, STEP_X, placeFirstLesson } = require('../.test-build/gameplay/DungeonLesson');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { spawnRunway } = require('../.test-build/gameplay/DungeonLandings');
const M = require('../.test-build/core/materials');

const oil = { ...BASE_RIG, PAYLOAD: 'oil' };
const prefs = () => {
  const state = new Map();
  return { getItem: key => state.get(key), setItem: (key,value) => state.set(key, value) };
};

test('Four-step guide: auto-climb, missed shots, aborted swaps and preview of untouched gear do not count', () => {
  const storage = prefs(), store = new GuidePreference(storage), g = new FirstDescent(store);
  a.ok(store.firstRun);
  g.trial(0, BASE_RIG);
  g.movement(18, -3, true, false);
  g.movement(28, 0, false, true);
  g.movement(35, -2, false, true);
  a.equal(g.step, 1);
  a.equal(g.cue(true, false, false), 'left');
  g.movement(38, -4, true, false);
  g.movement(27, -3.4, false, false);
  a.equal(g.step, 2);
  g.contact(110, 9, BASE_RIG);
  g.observeTarget(1, 1, 2);
  a.equal(g.step, 2);
  g.contact(CASK_X + 4, 8, BASE_RIG);
  g.observeTarget(0, 1, 1);
  a.equal(g.step, 2);
  g.observeTarget(1, 1, 3);
  a.equal(g.step, 3);
  g.cartridge('empty', 'oil', false);
  g.cartridge('empty', undefined, false);
  g.cartridge('empty', undefined, true);
  g.contact(CASK_X, 8, BASE_RIG);
  a.equal(g.cue(false, false, false), 'reload');
  g.cartridge('empty', 'oil', false);
  g.cartridge('oil', undefined, false);
  a.equal(g.cue(false, true, false), 'shoot');
  g.contact(CASK_X, 8, oil);
  a.equal(g.step, 3);
  g.cartridge('oil', undefined, true);
  g.contact(CASK_X, 8, BASE_RIG);
  a.equal(g.step, 3);
  g.contact(CASK_X, 8, oil);
  a.equal(g.step, 4);
  a.equal(g.cue(false, false, false), 'return');
  a.equal(g.cue(false, true, false), 'bench');
  a.equal(g.cue(false, true, true), 'fit');
  g.fit(0, oil, { ...oil });
  g.trial(0, oil);
  a.equal(g.finished, undefined);
  g.fit(0, oil, BASE_RIG);
  a.equal(g.cue(false, true, true), 'test');
  g.trial(0, oil);
  g.trial(1, BASE_RIG);
  a.equal(g.finished, undefined);
  g.trial(0, { ...BASE_RIG });
  a.equal(g.finished, 'done');
  a.equal(storage.getItem(GUIDE_KEY), 'done');
  a.equal(new GuidePreference(storage).firstRun, false);
});

test('First descent: real authored stair, landing, ignition, spread and quick switch on simulation ticks', () => {
  const sim = new SimulationEngine(200, 106), wizard = new WizardLab(), spawn = { x: 47, y: 51 };
  const d = { sim, wizard, layout: {spawn}, tower: { grammar: {}, encounters: [{}] },
    run: { floor: 1, state: 'playing', parts: {} }, gear: {items: []} };
  for (let i=1;i<199;i++) sim.world.set(i, spawn.y + 12, M.STONE);
  placeFirstLesson(d);
  a.ok(spawnRunway(sim.world,spawn).valid);
  a.equal(sim.world.mat[(spawn.y + 10) * sim.world.width + spawn.x + STEP_X], M.STONE);
  const g = new FirstDescent(new GuidePreference());
  const { player, input, wands } = wizard;
  wands.startRigKit(); player.reset(spawn.x,spawn.y);
  wands.onRigContact = (x,y,rig) => g.contact(x - spawn.x, y - spawn.y, rig);
  function advance(ticks, attack = false) {
    for (let i=0;i<ticks;i++) {
      const before = wands.casts;
      wizard.fireTap = attack && !i;
      sim.step();
      wizard.step(sim, []);
      g.tick(d, input.thrust, wands.casts > before);
    }
  }
  input.right = true;
  advance(15);
  input.thrust = true;
  advance(1);
  input.thrust = false;
  advance(7);
  input.right = false;
  advance(14);
  a.equal(g.step, 2);
  a.ok(player.grounded);
  wizard.aimX = spawn.x + CASK_X + 7;
  wizard.aimY = spawn.y + 9;
  advance(25, true);
  a.equal(wands.casts, 1);
  a.equal(g.step, 3);
  a.ok(sim.world.flags.some(v => v & M.BURNING));
  const { beginReload, stepRigging } = require('../.test-build/gameplay/DungeonRigging');
  const { newToolbox, RELOAD_TICKS } = require('../.test-build/gameplay/PartsInventory');
  d.run.parts = newToolbox(BASE_RIG);
  a.ok(beginReload(d));
  for(let i=0;i<RELOAD_TICKS;i++) {stepRigging(d); advance(1);}
  a.equal(g.step, 3);
  a.equal(wands.slots[0].rig.PAYLOAD, 'oil');
  advance(12,true);
  a.equal(wands.casts, 2);
  a.equal(g.step, 4);
  a.equal(player.hp, 100);
});

test('Skipping persists, replay can be explicitly requested, device prompts follow current input', () => {
  const db = prefs(), g = new FirstDescent(new GuidePreference(db));
  a.match(guideText('right', false), /空格/);
  a.match(guideText('right', true), /摇杆/);
  a.match(guideText('aim', false), /左键/);
  a.match(guideText('aim', true), /拖动/);
  a.match(guideText('reload', false), / R /);
  a.match(guideText('bench', true), /装配终端/);
  g.skip();
  a.equal(g.finished, 'skipped');
  a.equal(db.getItem(GUIDE_KEY), 'skipped');
  a.equal(new GuidePreference(db).firstRun, false);
  const retry = new FirstDescent(new GuidePreference(db));
  a.equal(retry.step, 1);
  a.equal(retry.finished, undefined);
  const deny = () => {throw Error('storage disabled');};
  const blocked = new GuidePreference({ getItem: deny, setItem: deny });
  new FirstDescent(blocked).skip();
  a.equal(blocked.firstRun, false);
});
