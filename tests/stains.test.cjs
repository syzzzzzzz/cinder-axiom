const test=require('node:test'),assert=require('node:assert/strict');
const {StainComponent}=require('../.test-build/gameplay/Stains');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {W,WATER,OIL,STEAM,ACID,ELECTRIC,AIR,FIRE,STONE}=require('../.test-build/core/materials');
function fixture(){
 const sim=new SimulationEngine(),s=new StainComponent();
 const step=(move=false,jet=false)=>s.step(sim,10,10,2,3,move,jet);
 return {s,sim,step,set:(x,y,m)=>sim.world.set(x,y,m)};
}
test('body water fraction excludes foot; water and steam rinse acid and oil',()=>{
 const {s,step,set}=fixture();set(10,13,OIL);set(11,13,ACID);step();assert.ok(s.oiled>0&&s.corroded>0);
 set(10,13,STEAM);set(11,13,AIR);const acid=s.corroded,oil=s.oiled;step();assert.ok(s.corroded<acid&&s.oiled<oil);
 set(10,13,WATER);step();assert.equal(s.waterFraction,0);set(11,12,WATER);step();assert.equal(s.waterFraction,1/6);
});
test('wet doubles electric damage and stuns 30 ticks, unlike dry; no damage replay',()=>{
 const {s,sim,step}=fixture();sim.world.flags[13*W+10]|=ELECTRIC;
 step();const dry=s.damage;assert.ok(dry>0);assert.equal(s.stunTicks,0);
 s.reset();s.wet=90;step();assert.equal(s.damage,2*dry);assert.equal(s.stunTicks,30);
 step();assert.equal(s.damage,0);assert.equal(s.damageSource,'');assert.equal(s.stunTicks,29);
});
test('jet ignites oil but not wet actor; heat can ignite oil too',()=>{
 const {s,sim,step,set}=fixture();set(10,13,OIL);step(false,true);assert.ok(s.burning>0);
 s.wet=90;set(11,10,FIRE);step(false,true);assert.equal(s.burning,0);
 s.reset();set(11,10,AIR);sim.world.temp[10*W+11]=200;step();assert.ok(s.burning>0);
});
test('acid drips into actual grid but cannot replace floor',()=>{
 const {s,sim,step,set}=fixture();s.corroded=90;for(let n=0;n<43;n++)step();assert.equal(sim.world.mat[13*W+11],ACID);
 set(11,13,STONE);for(let n=0;n<43;n++)step();assert.equal(sim.world.mat[13*W+11],STONE);
});
