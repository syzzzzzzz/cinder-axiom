const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Player } = require('../.test-build/gameplay/Player');
const { Wands } = require('../.test-build/gameplay/Wands');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { Enemies } = require('../.test-build/gameplay/Enemies');
const { BIOMES } = require('../.test-build/gameplay/Biomes');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { speciesBook, isInteractive } = require('../.test-build/gameplay/enemies/BiomeInteractiveEnemies');
const { castFieldSpell } = require('../.test-build/gameplay/WandFieldSpells');
const { bestiary } = require('../.test-build/i18n/Bestiary');

function scene(kind, y = 75) {
  const s = new SimulationEngine(180,128), w = s.world, p = new Player(), army = new Enemies();
  for (let x=0;x<w.width;x++) w.set(x,100,M.STONE);
  p.reset(89,88);
  const witnessed = [];
  army.reset([{kind,x:42,y}]);
  const e = army.targets[0], x = Math.floor(e.x+e.width/2), b = Math.floor(y+e.height/2);
  army.onPhysicalDeath = (...args) => witnessed.push(args);
  e.timer = 0;
  const run = (steps=1) => {
    for (let i=0;i<steps;i++) army.step(s,p,{x:0,y:0,width:180,height:128});
  };
  function kill(source, origin='physicalChain') {
    assert.equal(e.dead,true,kind);
    assert.equal(e.fatalSource,source);
    assert.equal(e.env,true);
    assert.deepEqual(witnessed[0],[kind,origin,source]);
    assert.equal(army.envKills, army.breachKills+army.physicalChainKills);
    assert.ok(army.coinCount);
    run();
    assert.equal(witnessed.filter(v=>v[0]===kind).length,1);
  }
  return {s,w,p,army,e,run,x,y:b,kill};
}

test('real first-floor grammar spawns the extended roster and has field-guide translations', () => {
  const s = new SimulationEngine(1600,960);
  for (const [id,biome] of Object.entries(BIOMES)) {
    const cast = new Set(generateMacroTower(s,'A1-PASS',1,id,[],true).enemies.map(e=>e.kind));
    assert.equal(biome.enemies.filter(isInteractive).length,2);
    for (const key of biome.enemies.slice(2)) {
      assert.ok(cast.has(key),id+' '+key);
      assert.ok(bestiary[speciesBook[key].name]);
      assert.ok(bestiary[speciesBook[key].weakness]);
    }
  }
});

test('rock shell blocks the front, with breach credit only after an armed through-opening', () => {
  for (const armed of [false,true]) {
    const {s,w,e,army,run,x,y,kill} = scene('rock_shell_carrier');
    const hp = e.hp;
    e.hitAt(x+3,y,12,'SPARK_BOLT');
    assert.equal(e.hp,hp);
    e.hitAt(x-3,y,12,'SPARK_BOLT');
    assert.ok(e.hp < hp);
    w.set(x,54,M.STONE);
    s.registerWeakPoint(x,54,1,1);
    if (armed) s.markBreachSource(x,54,2);
    w.set(x,54,M.AIR);
    assert.ok(army.shardContact(x,y,3,M.STONE));
    run();
    kill('环境碎片',armed?'breach':'physicalChain');
  }
});
test('gas cyst pays into the local air field, then chains through exposed neighbors', () => {
  const {s,w,army,run,x,y,kill} = scene('marsh_gas_cyst');
  assert.ok(army.spawnOne(s,'POWDER_BEETLE',x+6,y-2));
  run();
  assert.ok(s.atmosphere.fuelAt(x,y) > .35 && s.atmosphere.oxygenAt(x,y) < 1);
  w.set(x-8,y-8,M.SPARK);
  run();
  kill('环境短路气爆');
  assert.equal(army.kills,2);
  assert.equal(s.atmosphere.fuelAt(x,y),0);
});
test('water hydra energizes connected water only and brine shorts it', () => {
  const {w,e,run,x,y,kill} = scene('arcing_hydra');
  for (let u=42;u<81;u++) if (u !== 68) w.set(u,y,M.WATER);
  e.charge = 1;
  run();
  assert.ok(w.flags[y*w.width+65]&M.ELECTRIC);
  assert.equal(w.flags[y*w.width+72]&M.ELECTRIC,0);
  w.set(x,y,M.BRINE);
  run();
  kill('环境盐水短路');
});
test('cold ballast loses buoyancy and must reach a floor to die', () => {
  const {w,e,run,x,y,kill} = scene('ballast_lurker');
  for (let v=72;v<100;v++) for (let u=40;u<65;u++) w.set(u,v,M.WATER);
  w.temp[y*w.width+x] = 2;
  run();
  assert.ok(e.response.crash && e.vy>0 && !e.dead);
  run(28);
  assert.ok(e.y>90);
  kill('环境气囊坠毁');
});
test('alkali tolerates a single acid speck, not a flooded acid bath', () => {
  const {s,w,e,run,x,y,kill} = scene('alkaline_spore_sac');
  w.set(x-2,y,M.ACID);
  run();
  assert.ok(!e.dead && w.mat.includes(M.ALKALI));
  s.brush(x,y,3,M.ACID);
  run();
  kill('环境酸碱沸腾');
});
test('real permanent magnet dislodges a ceiling leech; it spills on impact', () => {
  const {s,w,e,run,x,y,kill} = scene('acid_drip_leech');
  for (let u=40;u<54;u++) w.set(u,74,M.METAL);
  run();
  assert.equal(e.y,75);
  const field = castFieldSpell(s,'MAGNET_PIN',x+3,y,0,1,[e],true);
  assert.equal(field.placed,1);
  run(30);
  kill('环境坠落');
  assert.ok(w.mat.includes(M.ACID));
});
test('a real flux pulse collapses maglev instead of awarding an instant direct kill', () => {
  const {s,e,x,y,run,kill} = scene('mag_lev_hammerguard');
  const field = castFieldSpell(s,'FLUX_PULSE',x,y,0,1,[e]);
  assert.ok(Math.abs(field.fluxRate)>.28 && e.response.crash && !e.dead);
  run(30);
  kill('环境涡流坠毁');
});
test('solderer repairs a real broken latch; an adjacent quench kills it', () => {
  const {w,x,y,run,kill} = scene('crucible_solderer');
  w.set(x+6,y,M.METAL); w.set(x+8,y,M.METAL);
  run();
  assert.equal(w.mat[y*w.width+x+7],M.SOLDER);
  w.set(x,y,M.WATER);
  run();
  kill('环境急冷');
});
test('frozen armor absorbs hits and regenerates below freezing, then spills burning oil', () => {
  const {w,e,x,y,run,kill} = scene('cryo_oil_leech');
  const hp = e.hp;
  e.hurt(7,'SPARK_BOLT');
  assert.equal(e.hp,hp);
  w.temp[y*w.width+x] = -10;
  run();
  assert.ok(e.response.armor > 11);
  w.set(x,y,M.FIRE);
  run();
  kill('环境冻油燃烧');
  assert.ok(w.mat.includes(M.OIL) && w.flags.some(v=>v&M.BURNING));
});
test('brittle spider freezes puddles; steam shocks its crystal shell', () => {
  const {w,e,x,y,run,kill} = scene('supercooled_brittle_spider');
  const foot = e.y+e.height;
  w.set(x,foot,M.WATER);
  run();
  assert.equal(w.mat[foot*w.width+x],M.ICE);
  w.set(x,y,M.STEAM);
  run();
  kill('环境热冲击');
});
test('prism reflects a frontal beam and shatters on a real iron rail shot', () => {
  const {s,e,x,y,army,run,kill} = scene('refracting_prism_wraith');
  const hp=e.hp;
  e.hitAt(x+3,y,12,'PRISM_BEAM');
  assert.equal(e.hp,hp);
  run();
  assert.ok(army.bolts.some(b=>b.vx>0));
  const wand = new Wands();
  wand.startRigKit();
  assert.ok(wand.setRig(0,{...BASE_RIG,CHASSIS:'rail',PAYLOAD:'iron'}));
  for(let i=0;i<7;i++) wand.step(s,22,y,x,y,i===0,army.targets);
  run();
  kill('环境破镜');
});
test('tuning warden shatters nearby glass but rock blocks the wave; a slam resonates', () => {
  const {w,e,x,y,run,kill} = scene('resonant_tuning_warden');
  w.set(x+9,y,M.GLASS); w.set(x-12,y,M.GLASS);
  for (let v=-4;v<=4;v++) w.set(x-6,y+v,M.STONE);
  e.charge = 1;
  run();
  assert.equal(w.mat[y*w.width+x+9],M.AIR);
  assert.equal(w.mat[y*w.width+x-12],M.GLASS);
  e.hurt(9,'下砸');
  run();
  kill('环境共振');
});

test('production DungeonLab → RunTelemetry reports physical chain and breach separately, once', () => {
  const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
  const { WizardLab } = require('../.test-build/gameplay/WizardLab');
  const { createRunTelemetry } = require('../.test-build/game/RunTelemetry');
  const s = new SimulationEngine(), d = new DungeonLab(s,new WizardLab());
  d.start('INTERACTIVE-TELEMETRY');
  const prefs = new Map([['mininoita.telemetry.enabled','on']]);
  const environment = {
    window:{addEventListener(){}},document:{getElementById(){},addEventListener(){},hidden:false},
    location:{protocol:'file:'},localStorage:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)},
  };
  const previous = {};
  try {
    for(const [k,v] of Object.entries(environment)) {previous[k]=globalThis[k]; globalThis[k]=v;}
    const host = createRunTelemetry({ dungeon:d,isDungeon:()=>true,runOptions:{recordPlaytest:true} });
    host.begin();
    d.enemies.reset([{kind:'rock_shell_carrier',x:80,y:72},{kind:'arcing_hydra',x:120,y:72}]);
    s.world.set(83,50,M.STONE);
    s.registerWeakPoint(83,50,1,1);
    s.markBreachSource(83,50,2);
    s.world.set(83,50,M.AIR);
    s.world.set(125,76,M.BRINE);
    d.enemies.shardContact(83,76,4,M.ROCK);
    d.step();
    host.sync();host.sync();host.leave();
    const row = JSON.parse(prefs.get('mininoita.telemetry.events.v1')).at(-1);
    assert.deepEqual([row.kills,row.environmentKills,row.physicalChainKills,row.breachKills],[2,2,1,1]);
  } finally {
    for(const [k,v] of Object.entries(previous)) if (v===undefined) delete globalThis[k]; else globalThis[k]=v;
  }
});
