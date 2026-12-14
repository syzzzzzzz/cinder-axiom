const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { DungeonCombat } = require('../.test-build/gameplay/DungeonCombat');
const { Player, pixelAABBBlocked } = require('../.test-build/gameplay/Player');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { addPart, RELOAD_TICKS } = require('../.test-build/gameplay/PartsInventory');
const { beginReload, stepRigging, toolbox } = require('../.test-build/gameplay/DungeonRigging');

const idle = { left:false, right:false, thrust:false };
function stage() {
  const sim = new SimulationEngine(200,90), wizard = new WizardLab();
  const d = new DungeonLab(sim, wizard);
  d.start('PHYSICAL-CHORD-QA');
  sim.resize(200,90);
  const w = sim.world, p = wizard.player;
  for (let x = 0; x < w.width; x++) w.set(x,60,M.STONE);
  p.reset(20.25,48);
  d.enemies.reset([]);
  return { d,sim,w,p,wizard };
}
function balance(sim, m) {
  let n = sim.world.mat.filter(value => value === m).length;
  const pool = sim.particles;
  for (let i = 0; i < pool.count; i++) if (pool.mat[pool.active[i]] === m) n++;
  return n;
}

test('air-slam chord is rejected on the floor and lands exactly one stronger, wall-occluded physical shock', () => {
  const { d,sim,w,p } = stage();
  assert.equal(DungeonCombat.handle(d,'AirSlam'),false);
  assert.equal(p.stamina,100);
  for (let y = 33; y < 60; y++) w.set(42,y,M.STONE);
  d.enemies.reset([{kind:'OIL_SLIME',x:31,y:53},{kind:'OIL_SLIME',x:46,y:53}]);
  const [near,shielded] = d.enemies.targets, hit = p.onSlam, nearHp = near.hp, shieldedHp = shielded.hp;
  const impacts = [];
  p.onSlam = (...args) => { impacts.push(args); hit?.(...args); };
  p.reset(25.25,23);
  assert.ok(DungeonCombat.handle(d,'AirSlam'));
  assert.equal(p.stamina,88);
  assert.equal(DungeonCombat.handle(d,'AirSlam'),false);
  for (let t = 0; t < 18; t++) {
    p.step(sim,idle);
    assert.equal(pixelAABBBlocked(sim,p.x,p.y,p.width,p.height),false);
  }
  assert.equal(impacts.length,1);
  assert.deepEqual(impacts[0],[28,59,32,1.45]);
  assert.ok(near.vx > 0 && near.vy < 0 && near.hp < nearHp);
  assert.equal(shielded.vx,0);
  assert.equal(shielded.hp,shieldedHp);
  assert.equal(sim.explosions.count,0,'mechanical wave does not create a chemical explosion');
});

test('dash kick upgrades an active dash once, strengthens force, scatters oil and grains and stops at masonry', () => {
  const reference = stage(), a = reference.d, p0 = reference.p;
  a.enemies.reset([{kind:'OIL_SLIME',x:32,y:53}]);
  const [ordinary] = a.enemies.targets;
  assert.ok(p0.triggerKick(reference.sim,[ordinary]));
  const { d,sim,w,p } = stage();
  for (let y = 48; y < 60; y++) w.set(43,y,M.STONE);
  for (const origin of [27,46]) for (let x = origin; x < origin + 5; x++) {
    w.set(x,58,M.SAND);
    w.set(x,59,M.OIL);
  }
  d.enemies.reset([{kind:'OIL_SLIME',x:32,y:53},{kind:'OIL_SLIME',x:47,y:53}]);
  const [struck,shielded] = d.enemies.targets, shieldedHp = shielded.hp;
  assert.ok(d.triggerDash());
  const stamina = p.stamina, dash = p.dashActiveTicks;
  assert.ok(DungeonCombat.handle(d,'DashKick'));
  assert.equal(p.stamina,stamina,'existing dash is not charged twice');
  assert.equal(p.dashActiveTicks,dash);
  assert.equal(DungeonCombat.handle(d,'DashKick'),false);
  assert.ok(struck.vx > ordinary.vx*1.25 && struck.vy < ordinary.vy && struck.hp < ordinary.hp);
  assert.ok(struck.stains.stunTicks > 0);
  assert.equal(shielded.vx,0);
  assert.equal(shielded.hp,shieldedHp);
  const parcels = [...sim.particles.active.subarray(0,sim.particles.count)];
  for (const m of [M.SAND,M.OIL]) {
    assert.ok(parcels.some(i => sim.particles.mat[i] === m));
    assert.equal(balance(sim,m),10);
  }
  assert.equal(w.mat[58*w.width+46],M.SAND);
  assert.equal(w.mat[59*w.width+46],M.OIL);
  for (const i of parcels) assert.ok(sim.particles.vx[i] > 0 && sim.particles.vy[i] < 0);
  const hitX = struck.x;
  d.enemies.step(sim,p,d.camera,d.run.biomeId);
  assert.ok(struck.x > hitX + 1,'live enemy update must not overwrite the slide knockback');
  const x = p.x;
  for (let n = 0; n < 10; n++) {
    p.step(sim,idle);
    assert.equal(pixelAABBBlocked(sim,p.x,p.y,p.width,p.height),false);
  }
  assert.ok(p.x > x + 3 && p.x + p.width <= 43 + 1e-6);
});

test('coalesced dash kick also starts an honest dash; a cooling-down dash cannot be re-triggered', () => {
  const { d,p,sim } = stage();
  assert.ok(DungeonCombat.handle(d,'DashKick'));
  assert.equal(p.stamina,84);
  assert.ok(p.rolling);
  for (let n = 0; n < 18; n++) p.step(sim,idle);
  assert.ok(!p.rolling);
  assert.equal(DungeonCombat.handle(d,'DashKick'),false);
});

test('hot cartridge commit preserves a held physical trigger, live charge/cadence, and immutable payloads', () => {
  const { d,sim,wizard } = stage(), wands = wizard.wands, box = toolbox(d);
  wands.startRigKit({ ...BASE_RIG, PAYLOAD:'oil', FIELD_MOD:'coolant' });
  assert.ok(addPart(box,'coolant') && addPart(box,'brine'));
  wizard.aimX = 175;
  wizard.aimY = 53;
  wizard.casting = true;
  const slot = wands.slots[0];
  slot.charge = 80;
  wizard.step(sim,[]);
  assert.equal(wands.casts,1);
  const originalRig = slot.rig;
  assert.ok(beginReload(d,'brine'));
  assert.ok(wizard.casting);
  assert.equal(beginReload(d,'brine'),false);
  for (let i = 0; i < RELOAD_TICKS-1; i++) {
    stepRigging(d);
    wizard.step(sim,[]);
    assert.equal(slot.rig.PAYLOAD,'oil');
    assert.ok(wizard.casting);
  }
  assert.ok(wands.casts >= 3,'old cartridge continues firing during the live swap');
  const before = [slot.charge,slot.cooldown,slot.remaining,slot.heat,slot.overheated,wands.casts];
  const oldShots = wands.exportRuntime().moving;
  assert.ok(oldShots.some(q=>q.rig?.PAYLOAD === 'oil'));
  stepRigging(d);
  assert.equal(box.reload,undefined);
  assert.equal(wands.slots[0],slot);
  assert.equal(slot.rig.PAYLOAD,'brine');
  assert.equal(originalRig.PAYLOAD,'oil');
  assert.deepEqual([slot.charge,slot.cooldown,slot.remaining,slot.heat,slot.overheated,wands.casts],before);
  assert.ok(wizard.casting);
  for (let i = 0; i < RELOAD_TICKS && wands.casts === before[5]; i++) wizard.step(sim,[]);
  assert.ok(wands.casts > before[5],'a new shot needs no new press after the commit');
  const live = wands.exportRuntime().moving;
  assert.ok(live.some(q=>q.rig?.PAYLOAD === 'oil') && live.some(q=>q.rig?.PAYLOAD === 'brine'));
});

test('hot reload revalidates late ownership, mounting, death and prepaid payload; heat is never reset', () => {
  for (const fault of ['heat','ownership','mount','death','aliquot']) {
    const { d,wizard,p } = stage(), wands = wizard.wands, box = toolbox(d);
    wands.startRigKit();
    assert.ok(addPart(box,'brine') && addPart(box,'coolant'));
    const initial = wands.slots[0];
    initial.charge = 31;
    initial.heat = 100;
    initial.overheated = true;
    assert.ok(beginReload(d,'brine'));
    if (fault === 'ownership') delete box.counts.brine;
    if (fault === 'mount') assert.ok(wands.setRig(0,{ ...BASE_RIG, FIELD_MOD:'coolant' }));
    if (fault === 'death') p.hp = 0;
    if (fault === 'aliquot') initial.aliquot = 1;
    for (let i = 0; i < RELOAD_TICKS; i++) stepRigging(d);
    assert.equal(box.reload,undefined);
    const result = wands.slots[0];
    assert.equal(result.rig.PAYLOAD,fault === 'heat' ? 'brine' : 'empty');
    assert.equal(result.heat,100);
    assert.equal(result.charge,31);
    assert.ok(result.overheated);
    if (fault === 'aliquot') assert.equal(result.aliquot,1);
  }
});
