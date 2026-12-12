const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDungeonMap } = require('../.test-build/gameplay/MapValidator');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { ROOM_BLUEPRINTS, BLUEPRINT_GLYPHS, mirrorOpenMask } = require('../.test-build/gameplay/RoomBlueprints');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { BIOME_IDS } = require('../.test-build/gameplay/Biomes');
const M = require('../.test-build/core/materials');

function paint(w,x,y,width,height,m) {
  for (let j=y; j<y+height; j++) for (let i=x; i<x+width; i++) w.set(i,j,m);
}
function control() {
  const w = new GridWorld(320,224);
  paint(w,0,160,320,16,M.STONE);
  paint(w,208,80,96,16,M.STONE);
  paint(w,208,96,16,64,M.STONE);
  paint(w,288,96,16,64,M.STONE);
  paint(w,80,60,16,4,M.WOOD);
  const d = {
    spawn:{x:40,y:154},exit:{x:168,y:154},secret:{x:246,y:154},
    secretWall:{x:208,y:96,width:16,height:64,side:-1},
    breaches:[{x:80,y:60,width:16,height:4}],
    entities:[{x:171,y:150,kind:'E'}],oneWayPlatforms:[],
  };
  return {w,d};
}
test('9A: all eleven named hand-built room blueprints use exactly 18×24 valid glyphs', () => {
  const expected = ['START_HALL','EXIT_SANCTUM','COMBAT_GALLERY_A','COMBAT_GALLERY_B','FLOOD_RESERVOIR_A',
    'FLOOD_RESERVOIR_B','VERTICAL_SHAFT_A','VERTICAL_SHAFT_B','BACKDRAFT_TRAP_A','PRISM_CORRIDOR','SECRET_VAULT'];
  for (const id of expected) assert.ok(ROOM_BLUEPRINTS[id], id);
  for (const [id, rows] of Object.entries(ROOM_BLUEPRINTS)) {
    assert.equal(rows.length, 18, id);
    for (const r of rows) {
      assert.equal(r.length,24,id);
      assert.ok([...r].every(c => BLUEPRINT_GLYPHS.includes(c)), id);
    }
  }
  for (let mask=0;mask<16;mask++) assert.equal(mirrorOpenMask(mirrorOpenMask(mask)),mask);
  assert.equal(mirrorOpenMask(2),8);
});

test('9A: five independent physical mutations each make a formerly valid raster fail its matching gate', () => {
  const pristine = control();
  assert.ok(validateDungeonMap(pristine.w,pristine.d).valid);
  const mutations = [
    ['criticalPathReachable', ({w}) => paint(w,128,0,16,160,M.STONE)],
    ['spawnSafe', ({w}) => w.set(41,153,M.ETHER)],
    ['secretRoomSealed', ({w}) => paint(w,208,96,16,64,M.AIR)],
    ['breachClearanceValid', ({w}) => paint(w,80,80,16,1,M.STONE)],
    ['entitiesUnstuck', ({w}) => w.set(177,155,M.WATER)],
  ];
  for (const [key,mutate] of mutations) {
    const scene=control(); mutate(scene);
    const report=validateDungeonMap(scene.w,scene.d);
    assert.equal(report[key],false,key);
    assert.equal(report.valid,false,key);
  }
});

test('9A: no mid-air jet reset; 80px rise reachable with 4px wooden one-way landing, 96px unreachable', () => {
  for (const [rise,expected] of [[80,true],[96,false]]) {
    const {w,d}=control(), y=160-rise;
    paint(w,96,y,48,4,M.WOOD);
    d.oneWayPlatforms.push({x:96,y,width:48,height:4});
    d.exit = {x:120,y:y-6};
    assert.equal(validateDungeonMap(w,d).criticalPathReachable,expected, 'rise '+rise);
  }
});

test('9A: a physical gap of four macro tiles can be crossed, five cannot without a separate landing', () => {
  for (const [gap,expected] of [[64,true],[80,false]]) {
    const w=new GridWorld(256,256), {d}=control();
    paint(w,0,128,48,16,M.STONE);
    paint(w,40+gap-8,128,96,16,M.STONE);
    d.spawn={x:40,y:122}; d.exit={x:40+gap+16,y:122};
    assert.equal(validateDungeonMap(w,d).criticalPathReachable,expected,'gap '+gap);
  }
});

test('9A: fifty consecutive seeds through real generation across all six biomes; mean retries below 1.5', () => {
  const s = new SimulationEngine(1600,960), totals = Object.create(null);
  const reasons = ['criticalPathReachable','spawnSafe','secretRoomSealed','breachClearanceValid','entitiesUnstuck'];
  let retries=0, max=0;
  for (let i=0;i<50;i++) {
    const biome=BIOME_IDS[i%BIOME_IDS.length], key='phase9a-'+i;
    const floor=generateMacroTower(s,key,1+i%4,biome,[],i===0);
    for (const gate of reasons) assert.equal(floor.validation[gate],true,key+': '+gate);
    assert.ok(floor.attempts>=1 && floor.attempts<=12,key);
    assert.ok(floor.validation.reachableStances>6,key);
    retries+=floor.attempts-1; max=Math.max(max,floor.attempts-1);
    totals[biome]=(totals[biome] || 0)+1;
  }
  console.log('9A physical seed sweep:',JSON.stringify({passed:50,retries,meanRetries:retries/50,maxRetries:max,totals}));
  assert.equal(Object.keys(totals).length,6);
  assert.ok(retries/50<1.5,'mean retries '+retries/50);
});
