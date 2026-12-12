const test=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
const {Wands}=require('../.test-build/gameplay/Wands');
const {previewProgram,WandPrograms}=require('../.test-build/gameplay/WandProgram');
const {castFieldSpell}=require('../.test-build/gameplay/WandFieldSpells');
const {electromagneticFor}=require('../.test-build/physics/ElectromagneticCoupling');
const timer=['ON_TIMER','SPARK_BOLT','REVERSE','BRINE_ORB'];

function scene(mat=M.AIR){
  const s=new SimulationEngine(144,64),w=new Wands();
  w.startAbyssKit();
  for(let x=36;x<47;x++)for(let y=18;y<42;y++)s.world.set(x,y,mat);
  const step=(fire=false,target)=>w.step(s,15,30,120,30,fire,target);
  return {s,w,step};
}
test('15.3 grammar validates position, recursion and action caps before reserving mana or flights',()=>{
  const {w}=scene();
  for(const cards of [
    timer.slice(0,3),[...timer,'REVERSE'],[...timer,'ON_TIMER','ON_HIT'],
    ['ON_HIT','BRINE_ORB','REVERSE','MAGNET_PIN'],
    ['ON_HIT','SPARK_BOLT','ON_TIMER','ON_HIT','MAGNET_PIN'],
    ['ON_HIT','FIREBALL','MULTI','MULTI','MULTI','BRINE_ORB'],
    ['ON_TIMER','SPARK_BOLT','REVERSE','__proto__'],[...timer,...timer],
  ]){
    assert.equal(w.installProgram(0,cards),false);
    assert.ok(previewProgram(cards).reason);
  }
  const q=new WandPrograms();
  for(let i=0;i<128;i++)assert.ok(q.launch(timer,1,1,0));
  assert.equal(q.pending,256);
  assert.equal(q.launch(timer,1,1,0),false);
  assert.equal(q.sequence,128);
  assert.equal(w.slots[0].program,undefined);
});
test('15.3 trigger clock, mana floor, cooldown and child reservation are enforced by actual Wands.step',()=>{
  const {w,s,step}=scene(M.STONE),slot=w.slots[0],events=[];
  const cards=['ON_HIT','SPARK_BOLT','MULTI','BRINE_ORB','ON_TIMER','MERCURY_ORB'];
  assert.ok(w.installProgram(0,cards));
  w.programs.onAction=e=>events.push([e.tick,e.depth,e.slot,e.childSeq,e.card]);
  slot.manaRegen=0;slot.mana=w.manaCost()-.01;
  step(true);assert.equal(w.casts,0);assert.equal(w.programs.pending,0);
  slot.mana=2*previewProgram(cards).cost;
  step(true);assert.equal(w.casts,1);
  assert.equal(slot.mana,w.manaCost());
  step(true);assert.equal(w.casts,1);assert.equal(w.programs.pending,6);
  w.clearProgram(0);
  for(let i=0;i<16;i++)step();
  assert.deepEqual(events,[[6,1,3,0,'BRINE_ORB'],[6,1,3,1,'BRINE_ORB'],[6,1,3,2,'BRINE_ORB'],
    [18,2,5,0,'MERCURY_ORB']]);
  assert.ok(s.world.mat.includes(M.BRINE)&&s.world.mat.includes(M.MERCURY));
  assert.equal(w.programs.pending,0);
});
test('15.3 same-tick slot and cast order, timer not substituted for hit, failed restore atomicity',()=>{
  const {s}=scene(),q=new WandPrograms(),events=[];
  q.onAction=e=>events.push([e.castSeq,e.slot,e.polarity]);
  q.launch(['ON_HIT','SPARK_BOLT','REVERSE','FLUX_PULSE'],10,10,0);
  q.launch(['ON_TIMER','SPARK_BOLT','MAGNET_PIN','REVERSE','FLUX_PULSE'],10,24,0);
  q.launch(timer,10,48,0);
  for(let i=0;i<11;i++)q.step(s);
  const before=q.exportState(),bad=structuredClone(before);
  bad.flights[0].depth=3;
  assert.throws(()=>q.importState(bad));
  assert.deepEqual(q.exportState(),before);
  assert.equal(events.length,0);
  q.step(s);
  assert.deepEqual(events,[[2,2,1],[2,4,-1],[3,3,-1]]);
  assert.ok(s.world.mat.includes(M.MAGNET));
});
test('15.3 loaded field payloads solve only their local conductors, no global EM operator',()=>{
  function apply(card,m,polarity=1){
    const {s}=scene(m);
    const r=castFieldSpell(s,card,35,30,0,polarity);
    assert.equal(electromagneticFor(s.world),undefined);
    return {s,r};
  }
  const live=apply('ELECTRODE_PAIR',M.BRINE);
  assert.ok(live.r.current>0&&live.r.heat>0&&live.r.hydrogen>0&&live.s.world.mat.includes(M.HYDROGEN));
  assert.equal(apply('ELECTRODE_PAIR',M.GLASS).r.hydrogen,0);
  const dust=apply('GALVANIC_DUST',M.BRINE);
  assert.ok(dust.r.dissolved>0&&dust.r.heat>0&&dust.s.world.mat.includes(M.COPPER));
  assert.equal(apply('GALVANIC_DUST',M.GLASS).r.dissolved,0);
  const pulse=apply('FLUX_PULSE',M.SOLDER),inverse=apply('FLUX_PULSE',M.SOLDER,-1);
  assert.ok(pulse.r.heat>0&&pulse.r.fluxRate!==0);
  assert.equal(pulse.r.fluxRate,-inverse.r.fluxRate);
  assert.equal(apply('FLUX_PULSE',M.GLASS).r.heat,0);
  const pos=apply('RAIL_IMPULSE',M.MERCURY),neg=apply('RAIL_IMPULSE',M.MERCURY,-1);
  assert.equal(pos.s.particles.count,1);
  assert.equal(pos.s.particles.mat[0],M.MERCURY);
  assert.ok(pos.s.particles.vx[0]===-neg.s.particles.vx[0]&&pos.s.particles.vx[0]>0);
  assert.equal(pos.s.world.mat.filter(m=>m===M.MERCURY).length,11*24-1);
  assert.equal(apply('RAIL_IMPULSE',M.AIR).s.particles.count,0);
});
test('15.3 JSON restore retains pending trigger plus pierced target identity and shared infusion debit',()=>{
  const a=scene(),b=scene();
  function dummy(){
    return {x:18,y:28,width:16,height:6,wet:0,hits:0,hurt(){this.hits++;}};
  }
  const t=dummy(),other=dummy();
  const item=a.w.slots[0];item.amplifier='FOCUS';item.modifier='TRIPLE_CAST';
  item.infusion={element:'OIL',remaining:1};
  a.step(true,t);assert.ok(t.hits);
  a.w.installProgram(1,timer);a.w.select(1);a.step(true,t);
  const saved=JSON.parse(JSON.stringify(a.w.exportRuntime([t])));
  assert.ok(saved.programs.flights.length&&saved.moving.length&&saved.infusions.length===1);
  b.w.importRuntime(saved,[other],b.s);
  assert.equal(other.hits,0);
  const count=t.hits;
  for(let i=0;i<20;i++){a.step(false,t);b.step(false,other);}
  assert.equal(t.hits-count,other.hits);
  assert.deepEqual(b.s.world.mat,a.s.world.mat);
  const state=(v,t)=>JSON.parse(JSON.stringify(v.w.exportRuntime([t])));
  assert.deepEqual(state(a,t),state(b,other));
});
test('15.3 only actual solder heat is reported; rigid transfer requires conductivity and a clear impulse path',()=>{
  function heat(m,card){
    const {s}=scene(m);let deposited=0;
    const observer={onFieldHeat(x,y,q,kind){
      assert.equal(s.world.mat[y*s.world.width+x],M.SOLDER);
      assert.equal(kind,card==='FLUX_PULSE'?'eddy':'joule');
      deposited+=q;
    }};
    const result=castFieldSpell(s,card,35,30,0,1,[observer]);
    assert.ok(result.heat>=deposited);
    return deposited;
  }
  for(const card of ['FLUX_PULSE','ELECTRODE_PAIR']){
    assert.ok(heat(M.SOLDER,card)>0);
    assert.equal(heat(M.GLASS,card),0);
  }
  const {RigidBodySystem}=require('../.test-build/physics/RigidBody2D');
  function speed(m,blocked,polarity){
    const {s}=scene(),ids=[];
    const rigid=s.explosions.rigid=new RigidBodySystem(s.world,s.dirty);
    for(let a=40;a<46;a++)for(let b=28;b<34;b++){
      s.world.set(a,b,m);ids.push(b*s.world.width+a);
    }
    assert.ok(rigid.extract(ids)>0);
    if(blocked)for(let y=0;y<64;y++)s.world.set(38,y,M.STONE);
    castFieldSpell(s,'RAIL_IMPULSE',35,30,0,polarity);
    return rigid.bodies[0].vx;
  }
  assert.equal(speed(M.GLASS,false,1),0);
  assert.equal(speed(M.METAL,true,1),0);
  const v=speed(M.METAL,false,1);
  assert.ok(v>0);
  assert.equal(speed(M.METAL,false,-1),-v);
});
