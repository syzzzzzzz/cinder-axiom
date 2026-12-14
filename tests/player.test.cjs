const test=require('node:test'), a=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Player}=require('../.test-build/gameplay/Player');
const idle={left:false,right:false,thrust:false}, right={...idle,right:true}, jet={...idle,thrust:true};
function scene(){const s=new SimulationEngine(),p=new Player();for(let x=0;x<100;x++)s.world.set(x,60,M.STONE);p.reset(20,48);return {s,p};}
for(const h of [1,2,3,4,5,6,7])test('pixel step height '+h,()=>{
 const {s,p}=scene();for(let x=36;x<90;x++)for(let y=60-h;y<60;y++)s.world.set(x,y,M.STONE);
 for(let n=0;n<30;n++)p.step(s,right);
 if(h<=6){a.ok(p.x>40);a.equal(p.y,48-h);}else{a.ok(p.x<=30);a.equal(p.y,48);}
});
test('sand burial moves grains out of body without material loss',()=>{
 const {s,p}=scene();for(let y=48;y<57;y++)for(let x=20;x<26;x++)s.world.set(x,y,M.SAND);
 p.step(s,idle);a.equal(s.world.mat.filter(m=>m===M.SAND).length,54);
 for(let y=48;y<57;y++)for(let x=20;x<26;x++)a.notEqual(s.world.mat[y*M.W+x],M.SAND);
});
test('ground tap jumps off wood without heat, embers, thrust or fuel cost',()=>{
 const {s,p}=scene();
 s.world.set(23,60,M.WOOD);
 const i=60*M.W+23, before=s.world.temp[i];
 p.step(s,{...idle,thrustTap:true});
 a.ok(p.y<48);a.equal(p.stamina,100);a.equal(p.jetting,false);
 a.equal(s.particles.count,0);a.equal(s.world.temp[i],before);
 a.equal(s.world.flags[i]&M.BURNING,0);
 a.equal(s.airflow.velocityY(23,60),0);
});
test('held dry propulsion spends fuel and emits downward airflow but never lights wood',()=>{
 const {s,p}=scene();
 for(let x=20;x<27;x++)s.world.set(x,60,M.WOOD);
 const i=60*M.W+23, before=s.world.temp[i];
 for(let n=0;n<12;n++)p.step(s,jet);
 a.ok(p.jetting&&!p.hotJet&&p.y<44);a.ok(p.stamina<100);
 a.equal(s.particles.count,0);a.equal(s.world.flags[i]&M.BURNING,0);a.equal(s.world.temp[i],before);
 let wind=0;for(let y=35;y<=60;y++)wind=Math.max(wind,s.airflow.velocityY(23,y));
 a.ok(wind>0.1);
 const spent=p.stamina;p.step(s,idle);a.ok(p.stamina>spent);
});
test('held dry propulsion is harmless next to fuel; only oil or a successful overheat cast emits embers',()=>{
 for(const mode of ['cold','oil','overheat','noMana']){
  const {s,p}=scene();p.reset(20,38);
  if(mode==='oil')p.stains.oiled=75;
  if(mode==='overheat'||mode==='noMana'){
   const {Wands}=require('../.test-build/gameplay/Wands'),w=new Wands();
   w.owner=p;w.slots[0].amplifier='OVERHEAT';
   if(mode==='noMana')w.slots[0].mana=0;
   w.step(s,50,30,75,30,true);
  }
  for(let n=0;n<3;n++)p.step(s,jet);
  a.equal(p.jetting,false);a.equal(s.particles.count,0);
  p.y=38.25;p.vy=-.5; // fuel starts below support-probe range, in exhaust reach
  const x=Math.floor(p.x+3),y=Math.ceil(p.y+p.height);
  s.world.set(x,y,M.GUNPOWDER);
  p.step(s,jet);
  const hot=mode==='oil'||mode==='overheat';
  a.equal(p.hotJet,hot,mode);a.equal(!!(s.world.flags[y*M.W+x]&M.BURNING),hot,mode);
  p.step(s,jet);
  a.equal(s.particles.count>0,hot);
  if(mode==='oil')a.ok(p.stains.jetOilFire);
 }
});
test('submersion reverses gravity and damps horizontal motion',()=>{
 const {s,p}=scene();p.reset(20,25);const other=scene();other.p.reset(20,25);
 for(let y=0;y<60;y++)for(let x=10;x<80;x++)s.world.set(x,y,M.WATER);
 for(let n=0;n<8;n++){p.step(s,right);other.p.step(other.s,right);}
 a.ok(p.y<25);a.ok(other.p.y>25);a.ok(p.vx<other.p.vx);
});
test('damage source, immunity window and reset survive fatal hit',()=>{
 const {s,p}=scene();a.equal(p.hurt(5,'A'),true);a.equal(p.hurt(20,'B'),false);a.equal(p.lastDamageSource,'A');
 for(let n=0;n<18;n++)p.step(s,idle);
 a.ok(p.hurt(100,'C'));a.ok(p.dead);a.equal(p.lastDamageSource,'C');p.reset(12,13);a.equal(p.hp,100);a.ok(!p.dead&&!p.invulnerable);
});
