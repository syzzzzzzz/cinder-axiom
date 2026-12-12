const test=require('node:test');
const a=require('node:assert/strict');
const path=require('node:path');
const root=process.env.MININOITA_TEST_BUILD||path.resolve(__dirname,'../.test-build');
const load=id=>require(path.join(root,id));
const {SimulationEngine}=load('core/SimulationEngine');
const {GameStructures}=load('game/GameStructures');
const {Player}=load('gameplay/Player');
const {Enemies}=load('gameplay/Enemies');
const {STONE,WATER}=load('core/materials');

function scene() {
  const s=new SimulationEngine(160,120), w=s.world, g=new GameStructures(s);
  g.bind(true);
  const r=g.bodies;
  function add(x,y,dx=6,dy=4){
    const ids=[];
    for(let j=y;j<y+dy;j++)for(let i=x;i<x+dx;i++){
      w.set(i,j,STONE);
      const k=j*w.width+i;
      w.temp[k]=j;w.moisture[k]=i;
      ids.push(k);
    }
    return r.extract(ids);
  }
  return {s,w,g,r,add};
}

test('14.2 | 128 congested bodies, full-pool refusal, settlement and real liquid reserve',()=>{
  const {w,r,add}=scene();
  for(let y=84;y<120;y++)for(let x=0;x<160;x++)w.set(x,y,WATER);
  for(let i=0;i<128;i++)a.ok(add(6+i%16*8,4+(i>>4)*7)>0);
  a.equal(add(142,13),-1);
  const times=[];
  r.radialImpulse(65,27,36,1);
  for(let t=0;t<150;t++){
    const t0=performance.now();
    r.step();
    times.push(performance.now()-t0);
    if(t%10===0||t===149){
      let rocks=0,water=0;
      for(const m of w.mat){rocks+=m===STONE;water+=m===WATER;}
      a.equal(rocks+r.bodies.reduce((n,b)=>n+b.n,0),129*24);
      a.equal(water,36*160);
      a.ok(r.bodies.every(b=>Number.isFinite(b.x+b.y+b.omega)));
    }
  }
  a.ok(r.pairContacts>0&&r.settled>0);
  times.sort((a,b)=>a-b);
  console.log({ticks:150,peakBodies:128,contacts:r.pairContacts,settled:r.settled,
    rigidOnlyMs:{p50:times[74],p95:times[142],p99:times[148]}});
});
test('14.2 | game wave accelerates live particles, splits a falling body and preserves its lanes',()=>{
  const {s,r,w,add}=scene();
  add(50,44,12,6);add(100,30);
  const before=r.bodies[0].mass;
  w.set(35,45,STONE);
  a.ok(s.particles.lift(45*w.width+35,0,0));
  s.explosions.triggerExplosion(44,45,30,2.6);
  a.ok(s.particles.vx[s.particles.active[0]]<0);
  a.equal(r.count,3);
  const [b,far,c]=r.bodies;
  a.equal(far.vx,0);a.equal(far.vy,0);
  a.ok(b.vx*b.mass+c.vx*c.mass>0);
  a.ok(Math.abs(b.mass+c.mass-before)<1e-9);
  a.ok(b.omega!==0&&c.vx>b.vx);
  a.equal(b.n+c.n,72);
  const keys=new Set();
  for(const q of [b,c]){
    let i=0;
    for(const key of q.mask){
      keys.add(key);
      a.equal(q.moisture[i],key%w.width);
      a.equal(q.temp[i++],Math.floor(key/w.width));
    }
  }
  a.equal(keys.size,72);
});
test('14.2 | breakable length link trades equal opposing momentum, snaps on excess strain',()=>{
  const {r,add}=scene();
  const one=add(10,30),two=add(34,30);
  a.ok(r.connect(one,two));
  a.equal(r.connect(two,one),false);
  const [p,q]=r.bodies;
  p.x-=2;r.step();
  a.ok(p.vx>0&&q.vx<0);
  a.ok(Math.abs(p.vx+q.vx)<1e-8);
  q.x+=20;r.step();
  a.equal(r.links.length,0);
});
test('14.2 | actor impulse is radial, not unconditional upward lift',()=>{
  const {s}=scene(), e=new Enemies(),p=new Player();
  p.x=53;p.y=60;
  e.reset([{kind:'OIL_SLIME',x:48,y:38}]);
  s.explosions.triggerExplosion(55,54,24,1);
  e.step(s,p);
  a.ok(p.vy>0);
  a.ok(e.audioTargets[0].vy<0);
});
test('14.2 | coupling OFF leaves terrain effect intact, no push or fracture of existing actors and bodies',()=>{
  const {s,r,w,add}=scene(),e=new Enemies(),p=new Player();
  p.x=53;p.y=60;
  e.reset([{kind:'OIL_SLIME',x:48,y:38}]);
  add(50,44,12,6);
  w.set(35,45,STONE);
  a.ok(s.particles.lift(45*w.width+35,0,0));
  s.explosions.transferMomentum=false;
  s.explosions.onImpact=(_,x,y,_strength,radius)=>e.wave(s,p,x,y,radius);
  s.explosions.triggerExplosion(44,45,30,2.6);
  a.ok(s.explosions.count===1&&s.particles.count>1);
  a.equal(r.count,1);
  a.equal(r.bodies[0].vx,0);a.equal(r.bodies[0].vy,0);
  a.equal(s.particles.vx[s.particles.active[0]],0);
  a.equal(p.vy,0);a.equal(e.audioTargets[0].vy,0);
});
test('14.2 | two flashes on a tick each push once without a third last-wave push',()=>{
  const {s}=scene(),e=new Enemies(),p=new Player();
  p.x=53;p.y=60;
  s.explosions.onImpact=(_,x,y,_strength,radius)=>e.wave(s,p,x,y,radius);
  s.explosions.triggerExplosion(55,54,24,1);
  const first=p.vy;
  s.explosions.triggerExplosion(55,54,24,1);
  a.ok(first>0);
  a.equal(p.vy,2*first);
  e.step(s,p);
  a.equal(p.vy,2*first);
});
