const test=require('node:test'),assert=require('node:assert/strict');
const {Compendium,COMPENDIUM}=require('../.test-build/progression/Compendium');
const {bindDiscoveries}=require('../.test-build/progression/DiscoverySignals');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Wands}=require('../.test-build/gameplay/Wands');
const {Player}=require('../.test-build/gameplay/Player');
const {Enemies}=require('../.test-build/gameplay/Enemies');
const {BossCrucible}=require('../.test-build/gameplay/BossCrucible');
const {seedAtmosphereShowcase,pulseAtmosphereShowcase}=require('../.test-build/ui/AtmosphereShowcase');
const M=require('../.test-build/core/materials');
const key='mininoita_compendium_v1';
const expected=['T','F','L','D'].flatMap((p,i)=>Array.from({length:[11,11,10,12][i]},(_,n)=>p+String(n+1).padStart(2,'0')));
function memory(initial) {
  const map=new Map(initial);
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v))};
}
function paint(s,x,y,width,height,m,temp) {
  const w=s.world;
  for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++){
    w.set(i,j,m); if(temp!==undefined) w.temp[j*w.width+i]=temp;
  }
  s.dirty.curr.rect(x,y,x+width-1,y+height-1);
}
function ticks(s,n) {for(let i=0;i<n;i++) s.step();}
test('10A + 10C: exactly 44 unique localized entries in the requested four ID ranges',()=>{
  assert.equal(COMPENDIUM.length,44);
  assert.deepEqual(COMPENDIUM.map(e=>e.id).sort(),[...expected].sort());
  assert.equal(new Set(COMPENDIUM.map(e=>e.name)).size,44);
  assert.equal(new Set(COMPENDIUM.map(e=>e.category)).size,4);
  for(const e of COMPENDIUM) for(const key of ['name','principle','tip','clue']){
    assert.match(e[key],/[\u3400-\u9fff]/,e.id+':'+key);
    assert.ok(e[key].trim().length>1,e.id);
  }
});

function thermal(store){
  function rig(height,temp) {
    const s=new SimulationEngine(96,80);
    bindDiscoveries(s.world,id=>store.record(id,'sandbox'));
    s.thermal.setDiffusionEnabled(false);
    paint(s,0,40,96,height,M.STONE);
    paint(s,29,36,34,4,M.THERMITE,temp);
    ticks(s,150);
    return s;
  }
  const warm=rig(6,200);
  assert.equal(warm.chemistry.elements.events.drilled,0);
  assert.ok(!store.has('T05'));
  const thin=rig(1,700);
  assert.ok(thin.chemistry.elements.events.drilled>=4,'many lateral holes do not equal a thick slab');
  assert.ok(!store.has('T05'));
  const thick=rig(6,700);
  assert.ok(thick.world.mat.subarray(46*96).includes(M.THERMITE));
  assert.ok(store.has('T05'));
}
function flash(store){
  const s=new SimulationEngine();
  bindDiscoveries(s.world,id=>store.record(id,'lab'));
  seedAtmosphereShowcase(s.world);
  s.dirty.curr.rect(0,0,s.world.width-1,s.world.height-1);
  pulseAtmosphereShowcase(s);
  ticks(s,48);
  assert.equal(s.atmosphere.backdrafts,0);
  assert.ok(!store.has('F02'));
  pulseAtmosphereShowcase(s);
  ticks(s,14);
  assert.equal(s.atmosphere.backdrafts,1);
  assert.ok(store.has('F02'));
}
function optics(store){
  const s=new SimulationEngine(180,100);
  bindDiscoveries(s.world,id=>store.record(id,'sandbox'));
  function cast(){
    const w=new Wands();
    assert.ok(w.configure(0,'NONE','PRISM_BEAM'));
    w.step(s,10,50,160,50,true);
    return w.lastPrismRays.length;
  }
  assert.equal(cast(),1);
  assert.ok(!store.has('L01'));
  paint(s,55,15,2,60,M.PRISM_CRYSTAL);
  assert.equal(cast(),4);
  assert.ok(store.has('L01'));
  assert.equal(cast(),4);
}
function defeat(store){
  const s=new SimulationEngine(1600,960),p=new Player(),e=new Enemies();
  bindDiscoveries(s.world,id=>store.record(id,'roguelike'));
  const b=new BossCrucible(s);
  p.reset(770,710);
  assert.equal(b.hp,1200);
  b.core.hurt(200,'法杖','ACID_FLASK');
  assert.equal(b.shellHp,0);
  assert.ok(!store.has('D09'));
  for(let i=0;i<121;i++) b.step(p,e);
  b.core.hurt(1199,'法杖','SPARK_BOLT');
  assert.equal(b.hp,1);
  assert.ok(!store.has('D09'));
  b.core.hurt(1,'法杖','SPARK_BOLT');
  b.step(p,e);
  assert.equal(b.dead,true);
  assert.ok(store.has('D09'));
  assert.equal(store.bossDefeated,true);
}
test('10A: four discoveries require actual successful events, persist mode/time and never repeat a notification',()=>{
  const disk=memory(),store=new Compendium(disk),toasts=[];
  store.subscribe(e=>toasts.push(e.id));
  thermal(store); flash(store); optics(store); defeat(store);
  const saved=JSON.parse(disk.getItem(key));
  const restored=new Compendium(disk), again=[];
  restored.subscribe(e=>again.push(e.id));
  for(const [id,mode] of [['T05','sandbox'],['F02','lab'],['L01','sandbox'],['D09','roguelike']]){
    assert.ok(restored.has(id));
    assert.equal(saved.unlocked[id].mode,mode);
    assert.ok(saved.unlocked[id].at>0);
    assert.equal(toasts.filter(k=>k===id).length,1);
  }
  assert.equal(saved.bossDefeated,true);
  const repeat=new SimulationEngine(128,64),w=new Wands();
  paint(repeat,48,18,2,32,M.PRISM_CRYSTAL);
  bindDiscoveries(repeat.world,id=>restored.record(id,'sandbox'));
  w.configure(0,'NONE','PRISM_BEAM'); w.step(repeat,8,32,100,32,true);
  assert.equal(w.lastPrismRays.length,4);
  assert.equal(again.filter(id=>id==='L01').length,0);
});

test('10A: persisted unlock counts and boss alternative equip exactly two prescribed three-slot wands and one bottle',()=>{
  const {ARCHETYPE_IDS,isArchetypeUnlocked,equipArchetype}=require('../.test-build/progression/Archetypes');
  const {RoguelikeRun}=require('../.test-build/gameplay/RoguelikeRun');
  const builds=[
    ['DEMOLITIONIST','OIL',['NONE','MINING_LASER','STABLE_FOCUS'],['POWDER_PACK','SPARK_BOLT','OVERHEAT']],
    ['CRYO_ARCHITECT','CRYO_GEL',['TRIPLE_CAST','CRYO_JET','BALANCED'],['SHARD_IMPACT','MUD_GLOB','BALANCED']],
    ['BACKDRAFT_PYRO','STICKY_TAR',['ETHER_PRIMER','TAR_WEB','BALANCED'],['TIMED_SPARK','SPARK_BOLT','RECOIL']],
    ['PRISM_ARCANIST','ETHER',['NONE','PRISM_BEAM','FOCUS'],['TRIGGER_LIGHTNING','WATER_FLASK','HIGH_PRESSURE']],
  ];
  assert.deepEqual([...ARCHETYPE_IDS].sort(),builds.map(b=>b[0]).sort());
  for(const [n,boss,mask] of [[0,false,1],[5,false,1],[6,false,3],[11,false,3],[12,false,7],
    [17,false,7],[18,false,15],[1,true,9]]){
    const ids=boss?['D09']:expected.slice(0,n);
    const unlocked=Object.fromEntries(ids.map(id=>[id,{at:123456,mode:'sandbox'}]));
    const progress=new Compendium(memory([[key,JSON.stringify({unlocked,bossDefeated:boss})]]));
    assert.equal(progress.count,n);
    for(const [index,[id,bottle,a,b]] of builds.entries()){
      const allowed=Boolean((1<<index)&mask),r=new RoguelikeRun(),w=new Wands();
      r.start('exact-10a-roles');
      assert.equal(isArchetypeUnlocked(id,progress.count,progress.bossDefeated),allowed,id);
      const applied=equipArchetype(r,w,id,progress.count,progress.bossDefeated);
      assert.equal(Boolean(applied),allowed,id+' after '+n+' records');
      if(!allowed) continue;
      assert.equal(w.slots.length,2);
      assert.deepEqual(w.slots.map(s=>[s.modifier,s.projectile,s.amplifier]),[a,b]);
      assert.equal(r.anvil.bottles[bottle],1);
      assert.equal(Object.values(r.anvil.bottles).reduce((a,b)=>a+b,0),1);
    }
  }
});
