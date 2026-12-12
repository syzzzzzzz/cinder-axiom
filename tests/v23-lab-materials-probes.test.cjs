const {test}=require('node:test');
const a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {RigidBodySystem}=require('../.test-build/physics/RigidBody2D');
const M=require('../.test-build/core/materials');
const fresh=()=>new SimulationEngine(24,24);
function put(s,x,y,m,t){
  const w=s.world,k=y*w.width+x;w.set(x,y,m);s.dirty.paint(x,y);
  if(t!==undefined) w.temp[k]=t;
  return k;
}
function fill(s,x,y,w,h,m){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)put(s,i,j,m);}
function cycle(s,n){for(let j=0;j<n;j++)s.step();}
function thermal(s){s.dirty.curr.rect(0,0,23,23);s.thermal.step();}
const count=(s,m)=>s.world.mat.reduce((n,v)=>n+(v===m),0);

test('v23 stable primary and product IDs, distinct hydrogen and mobile solid grains',()=>{
  a.equal(M.HYDROGEN,28);a.equal(M.properties.filter(p=>p.symbol==='HYDROGEN').length,1);
  for(let i=34;i<49;i++)a.equal(M.properties[i].id,i);
  a.equal(M.properties[M.SODIUM].phase,'SOLID');a.equal(M.mobilePhase[M.SODIUM],M.POWDER);
  a.equal(M.mobilePhase[M.SOLDER],M.SOLID);a.equal(M.mobilePhase[M.STONE],M.SOLID);
  for(const m of [M.SODIUM,M.QUICKLIME,M.WHITE_PHOSPHORUS,M.DRY_ICE]) a.ok(!M.properties[m].loadBearing);
  a.ok(M.MATERIAL_COUNT<=256);
});
test('light metal floats in water before contact, reacts only at interface; submerged oil is stable',()=>{
  const s=fresh(),w=s.world;
  put(s,6,8,M.WATER);put(s,6,9,M.SODIUM);s.cell(6,9,1);
  a.equal(w.mat[8*24+6],M.SODIUM);
  w.flags.fill(0);s.chemistry.cell(6,8);
  a.equal(count(s,M.HYDROGEN),1);a.equal(count(s,M.ALKALI),1);
  const i=w.mat.indexOf(M.HYDROGEN);a.ok(w.flags[i]&M.BURNING);
  s.chemistry.cell(i%24,Math.floor(i/24)); // fresh product cannot advance twice in a step
  w.flags[i]&=~M.MOVED;s.chemistry.cell(i%24,Math.floor(i/24));a.equal(w.mat[i],M.STEAM);
  const o=fresh();fill(o,0,0,24,24,M.OIL);put(o,12,6,M.SODIUM);cycle(o,24);
  a.equal(count(o,M.SODIUM),1);a.equal(count(o,M.HYDROGEN)+count(o,M.ALKALI),0);
});
test('hydration consumes contact, heats neighboring water into vapor; dry lime stays quiet',()=>{
  const s=fresh(),w=s.world;
  const k=put(s,9,10,M.QUICKLIME);put(s,10,10,M.WATER);const bath=put(s,10,9,M.WATER);
  s.chemistry.cell(9,10);a.equal(count(s,M.ALKALI),2);a.ok(w.temp[k]>20);a.ok(w.temp[bath]>100);
  thermal(s);a.equal(w.mat[bath],M.STEAM);
  const dry=fresh();put(dry,9,10,M.QUICKLIME);cycle(dry,10);a.equal(count(dry,M.ALKALI),0);
});
test('acid-base reaction yields neutral conductive brine; no residual corrosion or spontaneous fumes',()=>{
  const s=fresh(),w=s.world;
  put(s,8,9,M.ACID);put(s,9,9,M.ALKALI);s.chemistry.cell(8,9);
  a.equal(count(s,M.SALTWATER),2);a.equal(w.acidStrength[8+9*24],0);a.ok(w.temp[8+9*24]>20);
  a.ok(M.conducts(M.SALTWATER));put(s,7,9,M.METAL);cycle(s,20);
  a.equal(count(s,M.METAL),1);a.equal(count(s,M.HYDROGEN),0);
});
test('heavy white grains sink under water, resist submerged ignition, make pale fumes in breathable air',()=>{
  const s=fresh(),w=s.world;
  fill(s,7,7,8,8,M.WATER);const i=put(s,10,10,M.WHITE_PHOSPHORUS);s.chemistry.ignite(i);
  a.ok(!(w.flags[i]&M.BURNING));s.cell(10,10,1);a.equal(w.mat[i+24],M.WHITE_PHOSPHORUS);
  const j=put(s,3,6,M.WHITE_PHOSPHORUS);s.chemistry.cell(3,6);a.ok(w.flags[j]&M.BURNING);
  for(let k=0;k<22;k++)s.chemistry.cell(3,6);a.equal(w.mat[j],M.WHITE_FUME);
  const z=put(s,19,19,M.WHITE_PHOSPHORUS);
  s.atmosphere.oxygen.fill(0);s.chemistry.ignite(z);a.ok(!(w.flags[z]&M.BURNING));
});
test('dry ice sublimates from heat only, makes a cold dense oxygen-displacing gas',()=>{
  const s=fresh(),w=s.world;const k=put(s,10,10,M.DRY_ICE,-90);s.thermal.setDiffusionEnabled(false);
  thermal(s);a.equal(w.mat[k],M.DRY_ICE);s.thermal.depositEnergy(10,10,44);thermal(s);
  a.equal(w.mat[k],M.CARBON_DIOXIDE);a.ok(w.temp[k]<0);w.flags[k]=0;s.cell(10,10,1);
  a.equal(w.mat[k+24],M.CARBON_DIOXIDE);
  fill(s,8,8,4,4,M.CARBON_DIOXIDE);s.chemistry.cell(8,8);
  a.ok(s.atmosphere.oxygenAt(8,8)<.1);
});
test('mercury floats iron (water cannot), conducts, and never ignites; cold absorber has no glow',()=>{
  function trial(m){
    const s=new SimulationEngine(38,48),w=s.world;
    const b=new RigidBodySystem(w,s.dirty);fill(s,0,46,38,2,M.STONE);fill(s,0,20,38,26,m);
    fill(s,15,7,6,5,M.METAL);const ids=[];
    for(let i=0;i<w.size;i++)if(w.mat[i]===M.METAL)ids.push(i);
    a.ok(b.extract(ids));for(let j=0;j<100;j++)b.step();
    return b.bodies[0]?.y??Math.floor(w.mat.indexOf(M.METAL)/38);
  }
  a.ok(trial(M.MERCURY)<27);a.ok(trial(M.WATER)>34);
  a.ok(M.conducts(M.MERCURY));a.equal(M.ignition[M.MERCURY],0);a.ok((M.meta(M.MERCURY)>>>24)>200);
  a.ok(M.lightAbsorption[M.CARBON_BLACK]>.98);a.equal(M.meta(M.CARBON_BLACK)&0xffffff,0);
});
test('solder phase changes preserve conductivity; physical gap, not liquid phase, interrupts circuit',()=>{
  const s=fresh(),w=s.world;s.thermal.setDiffusionEnabled(false);
  put(s,7,8,M.METAL);const i=put(s,8,8,M.SOLDER,250),j=put(s,9,8,M.METAL);
  thermal(s);a.equal(w.mat[i],M.MOLTEN_SOLDER);a.ok(M.conducts(w.mat[i]));
  w.flags.fill(0);s.chemistry.energize(i,0);s.chemistry.cell(8,8);a.ok(w.flags[j]&M.ELECTRIC);
  w.flags.fill(0);s.cell(8,8,1);a.equal(w.mat[i],M.AIR);
  s.chemistry.energize(i-1,0);s.chemistry.cell(7,8);a.ok(!(w.flags[j]&M.ELECTRIC));
  w.temp[i+24]=100;thermal(s);a.equal(w.mat[i+24],M.SOLDER);
});
test('wax has reversible solid/liquid/vapor plateaus; vapor needs oxygen to sustain combustion',()=>{
  const s=fresh(),w=s.world;const i=put(s,12,12,M.WAX,100);
  s.thermal.setDiffusionEnabled(false);thermal(s);a.equal(w.mat[i],M.MOLTEN_WAX);
  w.temp[i]=295;thermal(s);a.equal(w.mat[i],M.WAX_VAPOR);
  s.atmosphere.oxygen.fill(0);s.chemistry.ignite(i);a.ok(!(w.flags[i]&M.BURNING));
  s.atmosphere.oxygen.fill(1);s.chemistry.ignite(i);a.ok(w.flags[i]&M.BURNING);
  put(s,12,12,M.WAX_VAPOR,140);thermal(s);a.equal(w.mat[i],M.MOLTEN_WAX);
  w.temp[i]=25;thermal(s);a.equal(w.mat[i],M.WAX);
});
test('aerogel contact resistance limits heat transfer; acid cannot attack it',()=>{
  function gained(m){
    const s=fresh(),w=s.world;
    const i=put(s,12,12,m,20);put(s,11,12,M.METAL,420);thermal(s);
    return (w.temp[i]+w.tempFraction[i]-20)*M.heatCapacity[m];
  }
  a.ok(gained(M.AEROGEL)<.05*gained(M.STONE));
  const s=fresh();put(s,5,6,M.AEROGEL);put(s,6,6,M.ACID);cycle(s,16);a.equal(count(s,M.AEROGEL),1);
});

const {LabProbes}=require('../.test-build/lab/LabProbes');
const {seedWindTunnel,standardFixtures,installFixture}=require('../.test-build/ui/WindTunnelShowcase');
const close=(v,w,eps=1e-4)=>a.ok(Math.abs(v-w)<eps,JSON.stringify([v,w]));
test('actual venturi measured with CH1/CH2 and signed up-to-down sections; no impulse proxy',()=>{
  const s=new SimulationEngine(),p=new LabProbes(),w=s.world;
  seedWindTunnel(w,'venturi');s.dirty.curr.rect(0,0,w.width-1,w.height-1);
  standardFixtures().forEach((f,j)=>installFixture(s,j,f));
  for(const [slot,x] of [[1,140],[2,236]]){
    a.ok(p.placePoint(slot,x,132,s));a.ok(p.placeLine(slot,x,88,x,176,s));
  }
  for(let i=1;i<=240;i++){s.step();p.sample(s);}
  const u=p.history('point',1),t=p.history('point',2),up=p.history('line',1),th=p.history('line',2);
  a.ok(t.latest('speed')>2*u.latest('speed'));a.ok(t.latest('dynamicPressure')>4*u.latest('dynamicPressure'));
  a.ok(t.latest('staticPressure')<u.latest('staticPressure')-1);
  a.ok(th.latest('meanNormalVelocity')>2*up.latest('meanNormalVelocity'));
  a.ok(th.latest('meanStaticPressure')<up.latest('meanStaticPressure')-1);
  const vol=up.latest('eulerVolumePerSec');
  a.ok(vol>0&&Math.abs(th.latest('eulerVolumePerSec')-vol)<.12*vol);
  a.equal(up.latest('gasPxPerSec'),0,'no material gas packets even though base air flows');
  const cell=(132>>2)*s.airflow.width+(236>>2);s.airflow.pulse[cell]=23;
  ++s.ticks;p.sample(s);close(t.latest('staticPressure'),s.airflow.pressure[cell]);close(t.latest('pulsePressure'),23);
  a.equal(t.count,241);
});
test('both directions of committed swaps counted; transport separated from actual chemical conversion',()=>{
  const s=fresh(),w=s.world,p=new LabProbes();
  p.placeLine(1,10,0,10,20,s);p.placeLine(2,10,20,10,0,s);p.placeRegion(1,11,8,12,8,s);
  const at=(x)=>8*24+x;put(s,10,8,M.WATER);put(s,11,8,M.SMOKE);put(s,12,8,M.WATER);
  ++s.ticks;p.sample(s);w.swap(at(10),at(11));++s.ticks;p.sample(s);
  const l=p.history('line',1),rev=p.history('line',2),rr=p.history('region',1);
  a.equal(l.latest('liquidPxPerSec'),60);a.equal(l.latest('gasPxPerSec'),-60);
  a.equal(rev.latest('liquidPxPerSec'),-60);close(l.latest('liquidMassPerSec'),60*M.density[M.WATER]);
  a.equal(rr.latest('material1'),M.WATER);a.equal(rr.latest('count1'),2);
  a.equal(rr.latest('rate1'),60);a.equal(rr.latest('conversionRate1'),0);
  s.chemistry.changePhase(at(11),M.STEAM);++s.ticks;p.sample(s);
  const water=rr.latest('material1')===M.WATER?1:2,steam=water===1?2:1;
  a.equal(rr.latest('conversionRate'+water),-60);a.equal(rr.latest('conversionRate'+steam),60);
  a.equal(l.latest('liquidPxPerSec'),0);a.equal(l.latest('gasPxPerSec'),0);
  p.removeProbe('line',1);p.removeProbe('line',2);a.equal(w.traceSwap,undefined);
  p.removeProbe('region',1);a.equal(w.traceConversion,undefined);
});
test('per-tick point ring, true electrical energy, unknown optical samples and no stale asynchronous data',()=>{
  const s=fresh(),w=s.world,p=new LabProbes(),x=8,y=8,i=put(s,x,y,M.METAL);
  a.equal(w.traceProcess,undefined);a.ok(p.placePoint(1,x,y,s));const pt=p.history('point',1);
  s.chemistry.energize(i,1);++s.ticks;p.sample(s);a.ok(pt.latest('energized'));a.ok(pt.latest('jouleHeat')>0);
  close(pt.latest('jouleHeat'),M.heatCapacity[M.METAL]*(w.temp[i]+w.tempFraction[i]-20));
  ++s.ticks;p.sample(s);a.equal(pt.latest('jouleHeat'),0);
  const gen=pt.generation;a.ok(Number.isNaN(pt.latest('irradiance')));
  a.ok(p.acceptLegacyLight(1,gen,1,2,2,30));a.ok(Number.isNaN(pt.value(0,pt.fieldIndex('irradiance'))));
  a.ok(p.acceptLight(1,gen,1,.2,2,31,.1,.2,.3));
  close(pt.value(0,pt.fieldIndex('blue')),.3);a.equal(pt.value(0,pt.fieldIndex('lightSourceTick')),1);
  a.ok(!p.acceptLight(1,gen,1,.4,2,32,.2,.4,.6));a.ok(Number.isNaN(pt.latest('blue')));
  for(let n=3;n<=604;n++){s.ticks=n;p.sample(s);a.equal(p.sample(s),false);}
  a.equal(pt.count,600);a.equal(pt.value(0,pt.fieldIndex('tick')),5);a.ok(!p.acceptLight(1,gen,1,.2,604,40,0,0,0));
  const data=JSON.parse(p.toJSON());a.equal(data.probes[0].rows.length,600);
  a.equal(data.probes[0].rows[0].materialName,M.properties[M.METAL].nameZh);a.equal(data.probes[0].rows[0].blue,null);
  a.match(p.toCSV(),/oxygen_pct/);a.match(p.toCSV(),/light_source_frame/);a.ok(p.toCSV().includes('point,1,8,8'));
  p.resetHistory(s.ticks);a.equal(pt.count,0);a.ok(!p.acceptLight(1,gen,604,2,604,50,1,1,1));
  p.clear();a.equal(w.traceProcess,undefined);a.equal(p.recordsCount,0);a.equal(p.sample(s),false);
});
test('clearing a running session measures the first line crossing and conversion over one tick',()=>{
  const s=fresh(),w=s.world,p=new LabProbes();
  const water=put(s,10,8,M.WATER),outside=put(s,11,8,M.AIR);
  p.placeLine(1,10,0,10,20,s);p.placeRegion(1,11,8,11,8,s);
  s.ticks=300;p.sample(s);p.resetHistory(s.ticks);
  w.swap(water,outside);s.chemistry.changePhase(outside,M.STEAM);
  ++s.ticks;p.sample(s);
  const line=p.history('line',1),region=p.history('region',1);
  a.equal(line.count,1);a.equal(line.latest('liquidPxPerSec'),60);
  a.equal(region.latest('material1'),M.STEAM);a.equal(region.latest('conversionRate1'),60);
  a.ok(Number.isNaN(region.latest('rate1')),'no pre-clear inventory baseline is exported');
});
test('region kinetic energy uses real rigid mass, inertia, angular velocity; large calorimeter has documented stride',()=>{
  const s=new SimulationEngine(200,130),w=s.world,p=new LabProbes(),rigid=new RigidBodySystem(w,s.dirty);
  const cells=[];for(let y=30;y<36;y++)for(let x=50;x<56;x++){w.set(x,y,M.STONE);cells.push(y*w.width+x);}
  a.ok(rigid.extract(cells,2,-1,.11)>=0);const b=rigid.bodies[0];
  p.placeRegion(1,0,0,180,120,s);++s.ticks;p.sample(s,rigid);
  const rr=p.history('region',1);a.equal(rr.latest('rigidCount'),1);
  close(rr.latest('kineticEnergy'),.5*(b.mass*(b.vx*b.vx+b.vy*b.vy)+b.inertia*b.omega*b.omega));
  for(let k=0;k<5;k++){++s.ticks;p.sample(s,rigid);}a.equal(rr.count,1);
  ++s.ticks;p.sample(s,rigid);a.equal(rr.count,2);a.equal(rr.latest('tick'),7);
});
