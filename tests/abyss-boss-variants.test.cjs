const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral } = require('../.test-build/gameplay/BossCathedral');
const { castFieldSpell } = require('../.test-build/gameplay/WandFieldSpells');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { abyssBossAt } = require('../.test-build/gameplay/bosses/AbyssBossVariants');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DungeonActorWake } = require('../.test-build/game/DungeonActorWake');
const { LoreDirector } = require('../.test-build/lore/LoreDirector');
const { storeDungeonFrame, restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const { bestiary } = require('../.test-build/i18n/Bestiary');

function create() {
  const s = new SimulationEngine(1600,960);
  return new DungeonLab(s,new WizardLab(),generateMacroTower,generateBossCathedral);
}
function gate(d) {
  const exit = d.layout.exit;
  d.wizard.player.reset(exit.x,exit.y);
  assert.ok(d.enter());
}
async function roundtrip(d) {
  const structures = new GameStructures(d.sim);
  structures.bind(true);
  const lore = new LoreDirector();
  lore.startRun(d.run.seed);
  lore.next();
  lore.enter(d.run.biomeId,d.run.floor);
  const bytes = await storeDungeonFrame({dungeon:d,structures,actorWake:new DungeonActorWake(),
    lore:lore.checkpoint(),options:{},discoveries:[],paused:false,requestedIgnition:false});
  const saved = await restoreDungeonFrame(bytes);
  assert.deepEqual(saved.d.boss.snapshot(),d.boss.snapshot());
  return saved.d;
}

test('production tower approaches and same-depth arenas preserve D3/4 while alternating D7+ variants', () => {
  const d = create();
  d.jump(3);
  assert.ok(!d.boss && d.tower.grammar);
  gate(d);
  assert.equal(d.boss.maxHp,330);
  assert.equal(d.boss.variantId,undefined);
  assert.ok(d.jumpToBoss());
  assert.equal(d.boss.maxHp,1200);
  assert.equal(d.boss.variantId,undefined);
  for (const depth of [7,8]) {
    d.jump(depth,'MINES',[]);
    assert.ok(!d.boss && d.tower.grammar);
    gate(d);
    assert.equal(d.boss.variantId,depth===7 ? 'pascal_hydro_titan' : 'crucible_fission_corona');
    assert.equal(d.run.floor,depth);
    assert.ok(bestiary[d.boss.snapshot().name]);
    const exit = d.layout.exit;
    d.wizard.player.reset(exit.x,exit.y);
    assert.equal(d.enter(),false,'the living boss still guards its portal');
  }
  for (const depth of [11,12,15,16]) {
    d.jump(depth);
    assert.equal(d.boss.variantId,abyssBossAt(depth,d.run.seed));
    assert.ok(d.tower.arena);
    if (depth===11) assert.equal(d.boss.variantId,'faraday_superconducting');
    if (depth===15) assert.equal(d.boss.variantId,'pascal_hydro_titan');
  }
  for (const depth of [3,4,5,6,9,10,13,14]) assert.equal(abyssBossAt(depth),undefined);
});

test('D11 arc feedback, counter-rotation, oxygen pulse at 25s, real vent, PHS3 continuation', async () => {
  const d = create();
  d.jump(11);
  const s = d.sim, w = s.world, b = d.boss, p = d.wizard.player;
  const step = () => { s.ticks++; b.step(p,d.enemies); b.step(p,d.enemies); };
  b.core.hurt(25,'CHAIN_LIGHTNING');
  assert.equal(b.rings.inner,60);
  assert.equal(b.rings.outer,85);
  assert.equal(b.hp,b.maxHp);
  for(let i=0;i<45;i++) step();
  b.core.hurt(10,'环境电弧');
  assert.equal(b.rings.inner,70);
  assert.equal(b.rings.redirected,2);
  for(let i=45;i<1499;i++) step();
  assert.equal(b.rings.emp,0);
  const outside = s.atmosphere.oxygenAt(500,615);
  assert.ok(s.atmosphere.oxygenAt(800,615)>.8);
  step();
  assert.equal(b.rings.emp,1);
  assert.equal(s.atmosphere.oxygenAt(800,615),0);
  assert.equal(s.atmosphere.oxygenAt(500,615),outside);
  assert.equal(b.rings.vents,0);
  for (let x=590;x<=591;x++) w.set(x,654,M.AIR);
  for (let i=0;i<8;i++) step();
  assert.equal(b.rings.vents,1);
  assert.ok(s.atmosphere.oxygenAt(590,654)>.8);
  const restored = await roundtrip(d);
  restored.sim.ticks++;
  restored.boss.step(restored.wizard.player,restored.enemies);
  assert.equal(restored.boss.rings.age,1509);
  assert.equal(restored.boss.rings.emp,1);
});

test('layered bath or an iron rail jam feeds heat into real solder, not a synthetic phase skip', () => {
  for (const rail of [false,true]) {
    const d = create();
    d.jump(11);
    const s = d.sim, w = s.world, b = d.boss, p = d.wizard.player, wand = d.wizard.wands;
    s.setActiveWindow(570,530,1070,820);
    const tick = () => {
      s.step();
      b.step(p,d.enemies);
    };
    if (rail) {
      assert.ok(wand.setRig(0,{...BASE_RIG,CHASSIS:'rail',PAYLOAD:'iron'}));
      for (let i=0;i<10;i++) wand.step(s,737,620,800,620,i===0,b.targets);
      assert.equal(b.rings.jams,1);
    } else {
      for (let i=0;i<8;i++) tick();
      assert.equal(b.rings.shorts,0);
      for(let x=784;x<=816;x++) for (let y=788;y<792;y++) w.set(x,y,M.OIL);
    }
    assert.equal(b.phase,1);
    for (let i=0;i<100 && b.phase===1;i++) tick();
    assert.ok(b.anchors.every(a=>rail?a.induction>0:a.joule>0),JSON.stringify(b.snapshot()));
    assert.ok(b.anchors.every(a=>a.molten && a.broken),JSON.stringify(b.snapshot()));
    assert.equal(b.phase,2);
    assert.equal(b.hp,b.maxHp);
  }
});

test('D8 P3: magnetic surge, oil rain, steam, reversal and PHS3', async () => {
  const d = create();
  d.jump(8);
  const s = d.sim, w = s.world, b = d.boss, p = d.wizard.player;
  assert.equal(b.phase,1);
  b.core.hurt(2000,'FIREBALL');
  assert.equal(b.phase,2);
  b.step(p,d.enemies);
  assert.equal(b.corona.age,0);
  b.core.hurt(820,'FIREBALL');
  assert.equal(b.phase,3);
  const i=550*w.width+740;
  w.set(740,550,M.IRON);
  assert.ok(s.particles.lift(i,0,0));
  const id = s.particles.active[0];
  const shot = {x:730,y:520,vx:0,vy:0,rig:{CHASSIS:'rail'}};
  w.set(862,545,M.WATER);
  b.step(p,d.enemies,undefined,[shot]);
  assert.ok(s.particles.vx[id]>0 && shot.vx>0);
  assert.ok(b.corona.jets && b.corona.rain && b.corona.steam);
  assert.equal(w.mat[545*w.width+862],M.AIR);
  assert.ok(w.mat.includes(M.OIL));
  for(let j=1;j<=54;j++) b.step(p,d.enemies,undefined,[shot]);
  assert.ok(s.particles.vx[id]<0 && shot.vx<0);
  const next = await roundtrip(d);
  next.boss.step(next.wizard.player,next.enemies);
  assert.equal(next.boss.corona.age,56);
});

test('D8 stress crack needs redirected molten material followed by real coolant; water alone fails', () => {
  const d = create();
  d.jump(8);
  const s = d.sim, w = s.world, b = d.boss, p = d.wizard.player;
  b.core.hurt(2000,'FIREBALL');
  b.core.hurt(800,'FIREBALL');
  const hp = b.hp;
  w.set(800,520,M.WATER);
  b.step(p,d.enemies);
  assert.equal(b.hp,hp);
  assert.equal(b.corona.returns,0);
  w.set(800,520,M.AIR);
  const field = castFieldSpell(s,'FLUX_PULSE',815,521,0,1,b.targets);
  assert.ok(Math.abs(field.fluxRate)>.28);
  for(let j=0;j<35 && !b.corona.exposed;j++) {
    s.particles.step();
    b.step(p,d.enemies);
  }
  assert.ok(b.corona.returns && b.corona.exposed);
  assert.equal(b.hp,hp);
  w.set(800,520,M.CRYO_GEL);
  b.step(p,d.enemies);
  assert.equal(b.corona.cracks,1);
  assert.equal(b.hp,hp-240);
  assert.equal(w.mat[520*w.width+800],M.COLD_NITROGEN);
});
