const test=require('node:test'), a=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Player}=require('../.test-build/gameplay/Player');
const idle={left:false,right:false,thrust:false}, right={...idle,right:true}, jet={...idle,thrust:true};
function scene(){const s=new SimulationEngine(),p=new Player();for(let x=0;x<100;x++)s.world.set(x,60,M.STONE);p.reset(20,48);return {s,p};}
for(const h of [1,2,3,4])test('pixel step height '+h,()=>{
 const {s,p}=scene();for(let x=36;x<90;x++)for(let y=60-h;y<60;y++)s.world.set(x,y,M.ROCK);
 for(let n=0;n<30;n++)p.step(s,right);
 if(h<=3){a.ok(p.x>40);a.equal(p.y,48-h);}else{a.ok(p.x<=30);a.equal(p.y,48);}
});
test('sand burial moves grains out of body without material loss',()=>{
 const {s,p}=scene();for(let y=48;y<57;y++)for(let x=20;x<26;x++)s.world.set(x,y,M.SAND);
 p.step(s,idle);a.equal(s.world.mat.filter(m=>m===M.SAND).length,54);
 for(let y=48;y<57;y++)for(let x=20;x<26;x++)a.notEqual(s.world.mat[y*M.W+x],M.SAND);
});
test('jet launches, spends stamina, emits real sparks, lights fuel and recharges',()=>{
 for(const m of [M.OIL,M.GUNPOWDER]){
  const {s,p}=scene();s.world.set(23,60,m);p.step(s,jet);
  a.ok(p.y<48);a.equal(p.stamina,99);a.ok(s.particles.count>0);a.ok(s.world.flags[60*M.W+23]&M.BURNING);
  p.step(s,idle);a.ok(p.stamina>99);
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
