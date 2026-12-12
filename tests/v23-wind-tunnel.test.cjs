const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {RigidBodySystem}=require('../.test-build/physics/RigidBody2D');
const {rigidWindLoad}=require('../.test-build/physics/RigidWindLoad');
const {seedWindTunnel,standardFixtures,installFixture}=require('../.test-build/ui/WindTunnelShowcase');
const M=require('../.test-build/core/materials');

const ticks=(s,n)=>{for(let i=0;i<n;i++)s.step();};
function mark(s){s.dirty.curr.rect(0,0,s.world.width-1,s.world.height-1);}
function lab(shape){
  const s=new SimulationEngine();
  s.clear();seedWindTunnel(s.world,shape);mark(s);
  standardFixtures().forEach((f,j)=>installFixture(s,j,f));
  return s;
}
function line(g,x){
  let count=0,flux=0,p=0,d=0;
  for(let y=88;y<176;y+=4)if(g.openAt(x,y)){
    const u=g.velocityX(x,y),v=g.velocityY(x,y);
    count++;flux+=4*u;p+=g.staticPressureAt(x,y);d+=.5*(u*u+v*v);
  }
  return {v:flux/(4*count),q:flux,p:p/count,d:d/count};
}
test('Venturi: actual throat mean velocity and dynamic pressure rise, measured projection pressure falls',()=>{
  const s=lab('venturi');ticks(s,240);
  const l=line(s.airflow,140),t=line(s.airflow,236),r=line(s.airflow,320);
  assert.ok(t.v>2*l.v && t.d>2*l.d && t.p<l.p-.4,JSON.stringify({l,t,r}));
  assert.ok(Math.abs(l.q-t.q)<.12*Math.abs(l.q) && Math.abs(l.q-r.q)<.12*Math.abs(l.q));
  assert.ok(Math.abs(t.v)>2*Math.abs(r.v));
  const i=(132>>2)*s.airflow.width+(236>>2);
  s.airflow.pulse[i]=37;
  assert.equal(s.airflow.staticPressureAt(236,132),s.airflow.pressure[i]);
  assert.ok(s.airflow.pressureAt(236,132)-s.airflow.staticPressureAt(236,132)>36);
});
test('cylinder screens normal flux, sustains a low-pressure separated wake, rolls passive tracers around both sides',()=>{
  const s=lab('cylinder'),g=s.airflow;
  let below=false,above=false,beyond=false;
  for(let n=0;n<300;n++){
    s.step();
    for(let i=0;i<g.tracers.life.length;i++) if(g.tracers.life[i]){
      const x=g.tracers.x[i],y=g.tracers.y[i];
      assert.ok(g.openAt(x,y));
      if(x>220&&x<252){below ||=y>148;above ||=y<116;}
      beyond ||=x>258;
    }
  }
  let minU=0,ccw=0,cw=0;
  for(let y=98;y<172;y+=4)for(let x=258;x<310;x+=4){
    minU=Math.min(minU,g.velocityX(x,y));
    ccw=Math.min(ccw,g.vorticityAt(x,y));cw=Math.max(cw,g.vorticityAt(x,y));
  }
  assert.ok(minU<-.05 && ccw<-.02 && cw>.02);
  assert.ok(g.staticPressureAt(258,132)<g.staticPressureAt(215,132));
  assert.ok(above && below && beyond,JSON.stringify({above,below,beyond}));
  for(let i=g.width+1;i<g.vx.length-g.width-1;i++){
    if(g.solidMask[i]||g.solidMask[i+1]) assert.equal(g.vx[i],0);
    if(g.solidMask[i]||g.solidMask[i+g.width]) assert.equal(g.vy[i],0);
  }
  g.devices.clear();ticks(s,550);
  assert.equal(g.tracers.active,0);
  assert.equal(s.chunks.sleepingChunkRatio,1);
  assert.ok(g.vx.every(v=>v===0) && g.vy.every(v=>v===0));
});
function duct(s,y0,y1){
  const w=s.world;
  for(let x=0;x<w.width;x++)for(let j=0;j<4;j++){w.set(x,y0+j,M.STONE);w.set(x,y1+j,M.STONE);}
}
function fans(s,x,y,x2,mode='ambient'){
  s.airflow.devices.set(0,'blower',x,y,0,3,mode);
  s.airflow.devices.set(1,'suction',x2,y,Math.PI,3,'ambient');
}
test('finite heated and cooled inlet advects real sensible energy; ice melts downwind, cold air and wall are controls',()=>{
  function run(mode,wall){
    const s=new SimulationEngine(140,80),w=s.world;
    duct(s,24,56);fans(s,30,42,116,mode);
    if(wall)for(let y=0;y<w.height;y++)w.set(63,y,M.STONE);
    for(let x=82;x<86;x++)for(let y=40;y<44;y++)w.set(x,y,M.ICE);
    mark(s);ticks(s,150);
    return {water:w.mat.reduce((n,m)=>n+Number(m===M.WATER),0),air:s.airflow.airTemperatureAt(78,42)};
  }
  const a=run('ambient',false),h=run('hot',false),c=run('cold',false),wall=run('hot',true);
  assert.ok(h.air>a.air+40 && c.air<a.air-20 && wall.air<h.air-40,JSON.stringify({a,h,c,wall}));
  assert.ok(h.water>a.water && !c.water);
});
test('blower carries atmospheric oxygen to an oxygen-starved fuel sample: same heat, distinct ignition response',()=>{
  function run(on){
    const s=new SimulationEngine(140,80),w=s.world;duct(s,24,56);mark(s);
    s.atmosphere.seedChamber(5,28,131,29,.12);
    if(on)fans(s,28,42,116);
    ticks(s,120);w.set(75,42,M.WOOD);
    const i=42*w.width+75;w.temp[i]=400;s.chemistry.ignite(i);
    return {o:s.atmosphere.oxygenAt(75,42),burn:w.burn[i]};
  }
  const a=run(false),b=run(true);
  assert.ok(a.o<.2 && a.burn===0 && b.o>.7 && b.burn>0,JSON.stringify({a,b}));
});
test('thin exposed grains follow density-dependent slip; exact material counts and a no-fan control',()=>{
  function run(m,on){
    const s=new SimulationEngine(160,90),w=s.world;duct(s,31,55);if(on)fans(s,32,46,135);
    mark(s);ticks(s,60);
    for(let y=49;y<55;y++)for(let x=42;x<52;x++)w.set(x,y,m);
    s.dirty.curr.rect(40,44,60,57);ticks(s,65);
    let n=0,x=0;for(let i=0;i<w.size;i++)if(w.mat[i]===m){n++;x+=i%w.width;}
    assert.equal(n,60);return x/n;
  }
  const light=run(M.ASH,true),heavy=run(M.SAND,true),off=run(M.ASH,false);
  assert.ok(light>heavy+3 && light>off+3,JSON.stringify({light,heavy,off}));
});
test('off-centre jet delivers force and torque via the real extracted contour; rest fluid has zero impulse',()=>{
  function run(on){
    const s=new SimulationEngine(140,80),g=s.airflow,w=s.world;
    if(on)fans(s,32,35,122);
    for(let i=0;i<60;i++)g.step();
    const ids=[];
    for(let y=27;y<54;y++)for(let x=46;x<50;x++){w.set(x,y,M.WOOD);ids.push(y*w.width+x);}
    const rigid=new RigidBodySystem(w,s.dirty);
    assert.ok(rigid.extract(ids)>0);
    const b=rigid.bodies[0];rigidWindLoad(b,g,w.width);return [b.vx,b.omega];
  }
  const r=run(true);
  assert.ok(r[0]>.03 && Math.abs(r[1])>.001);
  assert.deepEqual(run(false),[0,0]);
});
test('conditioned suction heats/cools the same incoming stream without injecting any extra air or momentum',()=>{
  function trial(mode) {
    const s=new SimulationEngine(96,64),g=s.airflow;
    s.clear();g.devices.set(0,'suction',64,34,Math.PI,2,mode);mark(s);
    ticks(s,65);
    const v=g.velocityX(58,34),p=g.staticPressureAt(64,34),t=g.airTemperatureAt(62,34);
    const q=g.devices.volume.reduce((a,b)=>a+b,0);
    assert.ok(v>0 && q<0 && g.devices.volume.every(n=>n<=0));
    assert.equal(g.devices.thermalPorts,mode==='ambient'?0:1);
    g.devices.remove(0);assert.equal(g.devices.thermalPorts,0);
    ticks(s,2000);
    assert.equal(s.chunks.sleepingChunkRatio,1);
    assert.equal(g.velocityX(58,34),0);
    assert.ok(Math.abs(g.airTemperatureAt(62,34)-20)<.15);
    return {v,p,t,q};
  }
  const a=trial('ambient'),h=trial('hot'),c=trial('cold');
  assert.equal(a.t,20);
  assert.ok(h.t>a.t+5 && c.t<a.t-5,JSON.stringify({a,h,c}));
  for(const field of ['v','p','q']) {assert.equal(a[field],h[field]);assert.equal(a[field],c[field]);}
});
