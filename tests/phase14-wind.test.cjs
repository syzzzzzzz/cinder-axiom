const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {RigidBodySystem}=require('../.test-build/physics/RigidBody2D');
const {rigidWindLoad}=require('../.test-build/physics/RigidWindLoad');
const {advanceBolts}=require('../.test-build/gameplay/EnemyBolts');
const {seedWindTunnel,standardFixtures,installFixture}=require('../.test-build/ui/WindTunnelShowcase');
const M=require('../.test-build/core/materials');

function ticks(sim,n) {for(let i=0;i<n;i++) sim.step();}
function mark(sim){sim.dirty.curr.rect(0,0,sim.world.width-1,sim.world.height-1);}
function section(g,x){
  let n=0,u=0,p=0;
  for(let y=88;y<176;y+=4) if(g.openAt(x,y)){
    n++;
    u+=g.velocityX(x,y);
    p+=g.staticPressureAt(x,y);
  }
  return {mean:u/n,static:p/n,flux:u*4};
}

function wallFlux(g){
  let peak=0;
  for(let i=0;i<g.vx.length;i++){
    if(g.solidMask[i]||g.solidMask[i+1]) peak=Math.max(peak,Math.abs(g.vx[i]));
    if(g.solidMask[i]||g.solidMask[i+g.width]) peak=Math.max(peak,Math.abs(g.vy[i]));
  }
  return peak;
}

test('14.2 duct: steady residual, signed pressure, wall insertion and zero-energy sleep',()=>{
  const s=new SimulationEngine(),g=s.airflow;
  s.clear();seedWindTunnel(s.world,'venturi');mark(s);
  standardFixtures().forEach((f,j)=>installFixture(s,j,f));
  ticks(s,240);
  const upstream=section(g,140),neck=section(g,236),residual=g.normalizedDivergence();
  assert.ok(neck.mean>2*upstream.mean && neck.static<upstream.static-.4);
  assert.ok(Math.abs(neck.flux/upstream.flux-1)<.05);
  assert.ok(residual<.01);
  assert.equal(wallFlux(g),0);
  for(let y=118;y<146;y++) s.world.set(236,y,M.STONE);
  s.dirty.curr.rect(236,118,236,145);
  s.step();
  const after=wallFlux(g);
  assert.equal(after,0);
  g.devices.clear();
  let stopped=0;
  for(let t=1;t<=550;t++) {
    s.step();
    if(!stopped&&!g.labWindActive) stopped=t;
  }
  const sleep=s.chunks.sleepingChunkRatio;
  console.log({upstream,neck,residual,wallPeak:after,stopped,sleep});
  assert.ok(stopped>0);
  for(const a of [g.vx,g.vy,g.pressure,g.vxNext,g.vyNext,g.divergence]) assert.ok(a.every(v=>v===0));
  assert.equal(g.normalizedDivergence(),0);
  assert.equal(sleep,1);
});

function duct(on){
  const s=new SimulationEngine(160,90),g=s.airflow;
  s.clear();
  for(let x=0;x<160;x++) for(let j=0;j<4;j++){
    s.world.set(x,24+j,M.STONE);s.world.set(x,56+j,M.STONE);
  }
  g.couplingEnabled=on;
  g.devices.set(0,'blower',32,42,0,3,'ambient');
  g.devices.set(1,'suction',132,42,Math.PI,3,'ambient');
  mark(s);ticks(s,65);
  return s;
}
function packet(name,on) {
  const s=duct(on),w=s.world,m=M[name],gas=M.phase[m]===M.GAS;
  const y0=gas?42:46;
  const pool=name==="WATER";
  for(let y=y0;y<=(gas?y0:55);y++)for(let x=pool?0:57;x<(pool?160:66);x++){
    w.set(x,y,m);
    w.life[y*w.width+x]=200;
  }
  mark(s);ticks(s,gas?6:30);
  let n=0,total=0;
  for(let i=0;i<w.size;i++) if(w.mat[i]===m){n++;total+=i%w.width;}
  assert.equal(n,pool?1600:gas?9:90);
  return {n,mean:total/n};
}
test('14.2 mechanical A/B: same fans, disable drag only',()=>{
  for(const name of ['SMOKE','FIRE','STEAM','ASH','SAND','WATER']){
    const on=packet(name,true),off=packet(name,false);
    console.log(name,on,off);
    assert.ok(on.mean-off.mean>(name==="WATER"?.35:3),name);
  }
  function mechanics(on){
    const s=duct(on),g=s.airflow,w=s.world;
    const speed=g.velocityX(60,42);
    const b={x:60,y:42,vx:0,vy:0,fire:true,life:80};
    advanceBolts(s,{dead:true},[b],1);
    const ids=[];
    for(let y=34;y<50;y++)for(let x=72;x<76;x++){w.set(x,y,M.WOOD);ids.push(y*w.width+x);}
    const rigid=new RigidBodySystem(w,s.dirty);
    assert.ok(rigid.extract(ids)>0);
    const body=rigid.bodies[0];
    rigidWindLoad(body,g,w.width);
    return {speed,bolt:b.vx,body:body.vx};
  }
  const on=mechanics(true),off=mechanics(false);
  console.log({on,off});
  assert.equal(on.speed,off.speed);
  assert.ok(on.bolt>.1 && on.body>.01);
  assert.equal(off.bolt,0);
  assert.equal(off.body,0);
});

test('14.2 open blast front couples momentum to water with no fan and preserves all parcels', () => {
  function measure(coupling) {
    const s = new SimulationEngine(144, 96), w = s.world;
    for (let x = 0; x < 144; x++) for (let y = 64; y < 67; y++) w.set(x, y, M.STONE);
    for (const start of [57, 82]) {
      for (let y = 56; y < 64; y++) for (let x = start; x < start + 6; x++) w.set(x, y, M.WATER);
    }
    const g = s.airflow;
    g.couplingEnabled = coupling;
    mark(s);
    s.explosions.setSeed(51);
    s.explosions.triggerExplosion(72, 52, 25, 2.5);
    let driven = 0, peak = 0, leftKick = 0, rightKick = 0, moves = 0, entraining = false;
    const applyDrag = s.entrainment.step.bind(s.entrainment), move = s.move.bind(s);
    s.entrainment.step = (...args) => {
      entraining = true;
      try { return applyDrag(...args); }
      finally { entraining = false; }
    };
    s.move = (x, y, i, toX, toY, j) => {
      if (entraining && w.mat[i] === M.WATER) {
        if (x < 72) leftKick += x - toX;
        else rightKick += toX - x;
        moves++;
      }
      return move(x, y, i, toX, toY, j);
    };
    for (let t = 0; t < 15; t++) {
      s.step();
      assert.equal(g.labWindActive, false);
      const displaced = w.mat.reduce((n, m, i) =>
        n + (m === M.WATER && g.drivesSurface(i % w.width, Math.floor(i / w.width)) ? 1 : 0), 0);
      driven += displaced;
      peak = Math.max(peak, Math.abs(g.velocityX(86, 59)), Math.abs(g.velocityX(59, 59)));
    }
    let left = 0, right = 0, nLeft = 0, nRight = 0;
    for (let i = 0; i < w.size; i++) if (w.mat[i] === M.WATER) {
      const x = i % w.width;
      if (x < 72) { left += x; nLeft++; }
      else { right += x; nRight++; }
    }
    return { left: left / nLeft, right: right / nRight, water: nLeft + nRight,
      driven, peak, leftKick, rightKick, moves };
  }
  const on = measure(true), off = measure(false);
  console.log({ blastWater: { on, off } });
  assert.equal(on.water, 96);
  assert.equal(off.water, 96);
  assert.ok(on.peak > 1 && off.peak > 1, 'wind front exists in both controls');
  assert.ok(on.driven > 0);
  assert.equal(off.driven, 0);
  assert.ok(on.leftKick > 0 && on.rightKick > 0 && on.moves > 0, 'the drag operator transfers outward momentum');
  assert.equal(off.moves, 0);
});
