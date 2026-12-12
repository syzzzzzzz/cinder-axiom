const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Wands } = require('../.test-build/gameplay/Wands');
const { ELEMENT_STATS } = require('../.test-build/gameplay/ElementSpellStats');
const M = require('../.test-build/core/materials');

function setup(id) {
  const sim = new SimulationEngine(320,140), wand = new Wands();
  sim.world.mat.fill(M.AIR); sim.world.temp.fill(20);
  wand.startAbyssKit(); assert(wand.configure(0,'NONE',id));
  for(let y=0;y<140;y++) sim.world.set(64,y,M.STONE);
  wand.owner={vx:0,vy:0};
  return {sim,wand};
}
function cast(id, target) {
  const {sim,wand}=setup(id), slot=wand.slots[0], before=slot.mana;
  for(let t=0;t<140;t++) {
    wand.step(sim,32,64,200,64,t===0,target);
    if(!t) assert.equal(slot.mana,before-ELEMENT_STATS[id].mana);
  }
  return {sim,wand};
}
const cells = (sim,mat) => sim.world.mat.reduce((n,m)=>n+(m===mat),0);
test('deposition integrates real material without overwriting the solid support or terrain behind it',()=>{
  for(const [id,m,count] of [
    ['THERMITE_LANCE',M.THERMITE,18],['CRYO_JET',M.CRYO_GEL,14],
    ['TAR_WEB',M.STICKY_TAR,18],['ETHER_BOMB',M.ETHER,27],['MUD_GLOB',M.MUD,144],
  ]) {
    const {sim,wand} = cast(id);
    assert.equal(cells(sim,m), count, id);
    for(let y=0;y<140;y++) {
      assert.equal(sim.world.mat[64+y*320],M.STONE,id);
      for(let x=65;x<76;x++) assert.notEqual(sim.world.mat[x+y*320],m,id);
    }
    if(id==='THERMITE_LANCE') {
      assert(wand.owner.vx<-2);
      assert(sim.world.temp.some((v,i)=>v===900 && sim.world.mat[i]===m));
    }
    if(id==='ETHER_BOMB') assert(sim.atmosphere.fuelGas.some(v=>Math.abs(v-0.45)<1e-6));
  }
});
test('sprays apply one paid direct hit per victim, plus real brittle/tar state',()=>{
  for(const [id,key,val] of [['CRYO_JET','brittleTicks',270],['TAR_WEB','tarTicks',210]]) {
    const mob={x:43,y:25,width:8,height:88,wet:0,stains:{oiled:0},hits:[],
      hurt(power){this.hits.push(power);}};
    cast(id,mob);
    assert.deepEqual(mob.hits,[ELEMENT_STATS[id].damage]);
    assert.equal(mob.stains[key],val);
  }
});
test('targeting through smoke or steam halves prism damage exactly once across a whole cloud',()=>{
  for(const medium of [M.AIR,M.SMOKE,M.STEAM]) {
    const {sim,wand}=setup('PRISM_BEAM');
    for(let x=40;x<49;x++) sim.world.set(x,64,medium);
    const mob={x:51,y:62,width:3,height:5,wet:0,hits:[],hurt(power){this.hits.push(power);}};
    wand.step(sim,32,64,90,64,true,mob);
    assert.deepEqual(mob.hits,[medium===M.AIR?22:11]);
    assert.equal(sim.world.temp[64*320+51],240);
    assert.equal(wand.lastPrismRays.length,1);
  }
});
test('fractional seconds accumulate correctly over repeated fixed-tick casts (0.14s at 60 Hz)',()=>{
  const {sim,wand}=setup('CRYO_JET'), slot=wand.slots[0], ticks=[];
  slot.burst=slot.remaining=100; slot.manaMax=slot.mana=1000;
  for(let t=0;t<50;t++) {
    const n=wand.casts; wand.step(sim,32,64,200,64,true);
    if(wand.casts>n) ticks.push(t);
  }
  assert.deepEqual(ticks,[0,9,17,26,34,42]);
});
test('paid downward thermite shot ignites from its nucleus and cuts through a ten-pixel floor',()=>{
  const s=new SimulationEngine(180,120), w=new Wands();
  s.world.mat.fill(M.AIR);
  for(let y=66;y<76;y++) for(let x=10;x<165;x++) s.world.set(x,y,M.STONE);
  w.startAbyssKit(); w.configure(0,'NONE','THERMITE_LANCE');
  for(let tick=0;tick<190;tick++) {
    w.step(s,80,25,80,95,tick===0);
    s.step();
  }
  assert(Array.from(s.world.mat.slice(75*180+60,75*180+100)).some(m=>m!==M.STONE));
});
