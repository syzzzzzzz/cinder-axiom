const {test} = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { coefficients } = require('../.test-build/core/WorldModifiers');
const { dungeon, resume } = require('./expedition.cjs');
const { pair, floorPlan } = require('../.test-build/gameplay/ExpeditionPlan');
const { hybridLabel, stepHybrid } = require('../.test-build/gameplay/AbyssLayers');
const { BIOMES } = require('../.test-build/gameplay/Biomes');
const { ABYSS_IDS } = require('../.test-build/gameplay/AbyssMutators');
const { applyMutators, available } = require('../.test-build/gameplay/Mutators');
const { attune } = require('../.test-build/gameplay/Expedition');
const { rigPower } = require('../.test-build/gameplay/RigEnergy');
const { castFieldSpell } = require('../.test-build/gameplay/WandFieldSpells');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');

const seed = 'AUDIT-PLAIN';
const matrix = [
  ['FROZEN_VAULT','FOUNDRY','热震裂谷', M.OIL, M.LAVA],
  ['FLOODED','CRYSTAL_HALL','沉没光棱殿', M.WATER, M.BRINE],
  ['MINES','CORROSIVE','蚀骨深坑', M.WOOD, M.ACID],
  ['FOUNDRY','CRYSTAL_HALL','激光熔炉', M.METAL, M.METAL],
  ['FLOODED','FROZEN_VAULT','浮油冰海', M.ICE, M.OIL],
];
test('D7–11 macro approaches mix real basins, emitters and two residents from each biome', async () => {
  const d = dungeon(seed);
  for (const [n, [a,b,title,left,right]] of matrix.entries()) {
    const depth = 7 + n;
    assert.equal(floorPlan(seed,depth).biomeId, a);
    d.jump(depth, a, []);
    const h = d.run.expedition.hybrid;
    assert.equal(hybridLabel(h), title);
    assert.deepEqual([h.primary,h.secondary], [a,b]);
    const actual = new Set(d.enemies.audioTargets.map(e => e.kind));
    assert.deepEqual(actual,new Set(h.enemies));
    assert.equal(actual.size,4);
    for (const id of [a,b]) assert.equal(BIOMES[id].enemies.filter(k => actual.has(k)).length,2);
    assert.ok(h.vents.length>=2);
    const q=h.vents[0], w=d.sim.world, i=(q.y-3)*w.width+q.x;
    assert.equal(w.mat[i-9],left);
    assert.equal(w.mat[i+9],right);
    assert.ok(d.run.expedition.events.length);
    if (depth === 7) {
      assert.ok(w.temp[i-9] < -60 && w.temp[i+9]>1000);
      const before=w.temp[i-11];
      stepHybrid(d);
      assert.ok(w.temp[i-11]<before);
    }
    if (depth === 8 || depth === 10) {
      const cell=i-w.width+9, before=w.temp[cell];
      stepHybrid(d);
      assert.ok(q.ray>24);
      if (depth === 8) assert.ok(w.flags[cell] & M.ELECTRIC);
      if (depth === 10) assert.ok(w.temp[cell] > before);
    }
    if (depth === 9) {
      stepHybrid(d);
      assert.equal(w.mat[i-5*w.width-8],M.ACID);
    }
  }
});

test('D12+ chaos pairs and double abyss effects are seed stable; D1–6 pools remain untouched', () => {
  const results=new Set();
  for(let i=12;i<100;i++) {
    const h=pair(seed,i), p=floorPlan(seed,i);
    assert.notEqual(h[0],h[1]);
    assert.deepEqual(h,pair(seed,i));
    assert.equal(p.biomeId,h[0]);
    assert.equal(new Set(p.mutatorIds).size,2);
    assert.ok(p.mutatorIds.every(k=>ABYSS_IDS.includes(k)));
    results.add(h.slice(0,2).join(':'));
  }
  assert.ok(results.size>=18);
  assert.equal(available(6).length,6);
  assert.equal(available(7).length,12);
  const d=dungeon();
  assert.throws(()=>d.run.jumpToDepth(6,undefined,['HYPEROXIA']));
  assert.ok(!d.run.expedition.hybrid);
});

test('PHS3 restores blended floor with forecast, active effects and exact changed surface',async()=>{
  const d=dungeon(seed);
  d.jump(7, 'FROZEN_VAULT',['HYPEROXIA','THERMAL_SIPHON']);
  const h=d.run.expedition.hybrid;
  d.sim.world.set(h.vents[0].x,h.vents[0].y-3,M.AIR,true);
  d.step();
  const copy=await resume(d);
  assert.deepEqual(copy.run.expedition,d.run.expedition);
  assert.deepEqual(copy.sim.world.mat,d.sim.world.mat);
  assert.deepEqual(copy.sim.atmosphere.oxygen,d.sim.atmosphere.oxygen);
  assert.deepEqual(copy.run.nextPlan(),d.run.nextPlan());
  assert.deepEqual(coefficients(copy.sim.world),coefficients(d.sim.world));
  assert.equal(copy.sim.explosions.radiusScale,1.5);
  assert.equal(copy.wizard.wands.slots[0].rig.CHASSIS,d.wizard.wands.slots[0].rig.CHASSIS);
});

test('Six deep mutations alter blast, air, actual electromagnetic impulse, acid deposition and rig behavior',()=>{
  const d=dungeon(seed);
  d.jump(7,'FROZEN_VAULT',['HYPEROXIA','THERMAL_SIPHON']);
  attune(d);
  const w=d.wizard.wands, s=d.sim.world;
  assert.equal(d.sim.explosions.radiusScale,1.5);
  assert.equal(coefficients(s).flame,1.5);
  assert.equal(d.sim.atmosphere.oxygenAt(100,100),1);
  assert.equal(w.tuning.cooling,.75);
  assert.equal(w.tuning.siphon,true);
  w.slots[0].heat=40;
  assert.ok(rigPower(w.slots[0],w.tuning.siphon)>1 && rigPower(w.slots[0])===1);
  const sim=new SimulationEngine(), world=sim.world;
  const layout={rooms:[{x:220,y:40,width:60,height:54}], spawn:{x:15,y:10}, pools:[], dripNodes:[],metalNodes:[]};
  const weather=applyMutators(sim,layout,['HYPOXIC_POCKETS','BRITTLE_GEOLOGY'],seed);
  assert.ok(sim.atmosphere.oxygenAt(240,60)<.1);
  const { configureDepthGradient } = require('../.test-build/gameplay/BiomeClimate');
  configureDepthGradient(sim,7,'FROZEN_VAULT');
  assert.ok(sim.atmosphere.oxygenAt(100,60)>.4);
  assert.ok(sim.atmosphere.oxygenAt(240,60)<.1);
  weather.restoreOxygen();
  assert.ok(sim.atmosphere.oxygenAt(240,60)<.1);
  assert.equal(coefficients(world).rock,.5);
  assert.equal(sim.explosions.radiusScale,1.6);
  const apply=ids=>applyMutators(sim,layout,ids,seed);
  const rail=()=>{
    world.set(228,150,M.MERCURY,true);
    return castFieldSpell(sim,'RAIL_IMPULSE',228,150,0,1).impulse;
  };
  const quiet=rail();
  assert.ok(Math.abs(quiet)>0);
  world.set(58,42,M.METAL,true);
  for (let i=0; i<world.width; i++) world.set(i,20,M.STONE,true);
  const effect=apply(['MAGNETIC_STORM','ACID_RAIN']);
  assert.ok(world.flags[42*world.width+58] & M.ELECTRIC);
  assert.equal(rail(),2*quiet);
  for(let i=0;i<36;i++) effect.step(sim);
  assert.ok(world.mat.subarray(21*world.width,22*world.width).includes(M.ACID));
});
