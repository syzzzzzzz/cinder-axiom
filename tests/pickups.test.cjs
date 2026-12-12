const test=require('node:test'),a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Pickups}=require('../.test-build/gameplay/Pickups');
const {W,STONE,LAVA,ACID}=require('../.test-build/core/materials');
const far={x:400,y:160,width:6,height:12};
const total=q=>[...q.value.slice(0,q.count)].reduce((x,y)=>x+y,0);
test('seeded double physical drops; capped pool retains every unit of value',()=>{
 const q=new Pickups(),r=new Pickups();q.reset('iron');r.reset('iron');
 q.drop(70,10,4,false);r.drop(70,10,4,false);a.deepEqual(q.vx,r.vx);a.equal(q.count,4);
 q.drop(70,10,4,true);a.equal(q.count,12);a.equal(total(q),12);
 for(let i=0;i<25;i++)q.drop(90+i,60,6,true,2);
 a.equal(q.count,256);a.equal(total(q),612);a.equal(q.gold,0);
 q.reset();a.equal(q.count,0);a.equal(q.gold,0);
});
test('coins arc, rebound weakly on a real stone shelf and roll to rest',()=>{
 const s=new SimulationEngine(),q=new Pickups();
 s.world.mat.fill(STONE,W*72,W*73);q.drop(100,55,3,false);
 let prev=q.vy[0],bounce=false,peak=55,landingX;
 for(let i=0;i<200;i++){q.step(s,far);peak=Math.min(peak,q.y[0]);
  if(prev>0&&q.vy[0]<0){bounce=true;a.ok(-q.vy[0]<prev*.4);landingX??=q.x[0];}
  prev=q.vy[0];a.ok(q.y[0]<72);}
 a.ok(peak<52&&bounce);a.ok(Math.abs(q.x[0]-landingX)>1);a.ok(q.y[0]>71);a.equal(q.vx[0],0);
});
for(const m of [LAVA,ACID])test('coins sink but retain value in hazardous material '+m,()=>{
 const s=new SimulationEngine(),q=new Pickups();s.world.mat.fill(m,W*50,W*85);
 s.world.mat.fill(STONE,W*85,W*86);q.drop(90,51,3,true);
 for(let i=0;i<220;i++)q.step(s,far);
 a.ok(q.y[1]>84&&q.y[1]<85);a.equal(q.count,6);a.equal(total(q),6);
});
test('24px threshold: gold flies to the player, not instant credit',()=>{
 const s=new SimulationEngine(),q=new Pickups(),p={x:97,y:94,width:6,height:12};q.drop(123,100,3,false);
 q.vx.fill(0);q.vy.fill(0);q.x[2]=125;q.step(s,p);
 a.ok(q.x[0]<123);a.equal(q.x[2],125);a.equal(q.gold,0);
 for(let i=0;i<30;i++)q.step(s,p);a.equal(q.gold,2);a.equal(q.count,1);
});
