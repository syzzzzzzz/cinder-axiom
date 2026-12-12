const test = require('node:test');
const a = require('node:assert/strict');
const {SimulationEngine} = require('../.test-build/core/SimulationEngine');
const {BiomeContraptions,stampBiomeDevices} = require('../.test-build/gameplay/BiomeContraptions');
const {tracePrism} = require('../.test-build/gameplay/ElementSpells');
const M = require('../.test-build/core/materials');
const fill = (s,x,y,width,height,mat) => {
  for (let k=0;k<height;k++) for (let j=0;j<width;j++) s.world.set(x+j,y+k,mat);
};
const read = (s,x,y) => s.world.mat[y*s.world.width+x];
const count = (s,x,y,w,h,m) => {
  let n=0;
  for(let r=0;r<h;r++)for(let c=0;c<w;c++)n+=read(s,x+c,y+r)===m;
  return n;
};
const none = ()=>undefined;
test('DrainPlug: actual 48×4 wood gate retains water; physically mining it empties the upper tank into a lower bay',()=>{
  const s=new SimulationEngine(112,96), device={kind:'drain',x:32,y:45};
  fill(s,14,22,3,23,M.STONE);fill(s,89,22,3,23,M.STONE);
  fill(s,14,45,78,4,M.STONE);fill(s,2,91,108,4,M.STONE);
  fill(s,17,30,72,15,M.WATER);
  stampBiomeDevices(s,[device]);
  const d=new BiomeContraptions(s,[device]); s.dirty.paint(32,45);
  for(let i=0;i<50;i++){s.step();d.step();}
  const before=count(s,17,22,72,23,M.WATER);
  a.equal(before,1080);a.equal(count(s,0,50,112,45,M.WATER),0);
  for(let y=45;y<49;y++)s.line(32,y,79,y,0,M.AIR);
  for(let i=0;i<160;i++){s.step();d.step();}
  a.ok(count(s,17,22,72,23,M.WATER)<before*0.2);
  a.ok(count(s,0,50,112,45,M.WATER)>before*0.8);
});
test('ArcNode: 42 warning ticks precede 180-tick discharge; only the connected water carries current',()=>{
  const s=new SimulationEngine(72,64), source={kind:'arc',x:15,y:40};
  fill(s,15,37,15,8,M.WATER);fill(s,34,37,15,8,M.WATER);
  stampBiomeDevices(s,[source]);
  const d=new BiomeContraptions(s,[source]);const alerts=[];
  d.onWarn=()=>alerts.push(d.clock);
  for(let i=1;i<180;i++)d.step();
  a.equal(s.world.flags[40*72+23]&M.ELECTRIC,0);a.deepEqual(alerts,[138]);d.step();
  a.equal(d.dischargeCount,1);a.ok(s.world.flags[40*72+23]&M.ELECTRIC);
  a.equal(s.world.flags[40*72+37]&M.ELECTRIC,0);
  for(let i=0;i<180;i++)d.step();a.deepEqual(alerts,[138,318]);a.equal(d.dischargeCount,2);
});
function opticalRoom(blocked=true) {
  const s=new SimulationEngine(196,96);
  const lamp={kind:'emitter',x:16,y:42,angle:0};
  const door={kind:'photoDoor',x:164,y:40,width:10,height:24,sensorX:139,sensorY:42};
  fill(s,63,39,4,8,M.PRISM_CRYSTAL);
  if(blocked)fill(s,98,40,2,6,M.STONE);
  const marks=[lamp,door];stampBiomeDevices(s,marks);
  return {s,lamp,door,d:new BiomeContraptions(s,marks)};
}
test('PhotoSensorDoor: no charge behind a blocker; 48 ticks of real refracted light retract both metal leaves',()=>{
  const {s,d}=opticalRoom();
  for(let i=0;i<60;i++)d.step();a.equal(d.doors[0].charge,0);a.equal(read(s,168,44),M.METAL);
  s.line(98,42,99,42,1,M.AIR);
  for(let i=0;i<47;i++)d.step();
  a.equal(d.doors[0].charge,47);a.equal(read(s,168,44),M.METAL);
  d.step();a.equal(d.doors[0].charge,48);a.equal(read(s,168,44),M.AIR);
  for(let i=0;i<5;i++)d.step();a.equal(count(s,164,40,10,24,M.METAL),0);
  const control=opticalRoom(false);fill(control.s,63,39,4,8,M.AIR);
  for(let i=0;i<60;i++)control.d.step();
  a.equal(control.d.doors[0].charge,0,'a direct line without the lens cannot open the lock');
});
test('PRISM_BEAM contacts charge the live receiver for its three physical light ticks, not indefinitely',()=>{
  const {s,d}=opticalRoom(false);
  s.brush(14,42,0,M.AIR); // remove the fixed emitter core
  tracePrism(s,16,42,0,none,none,none);for(let i=0;i<10;i++)d.step();
  a.equal(d.doors[0].charge,3);a.equal(read(s,168,44),M.METAL);
  for(let n=0;n<15;n++){tracePrism(s,16,42,0,none,none,none); for(let i=0;i<3;i++)d.step();}
  a.equal(d.doors[0].charge,48);d.dispose();
});
test('VentWindow: an intact or only scratched face stays sealed; a clear throat creates a real exchange flow',()=>{
  const {configureDepthGradient}=require('../.test-build/gameplay/BiomeClimate');
  const s=new SimulationEngine(112,96),m={kind:'vent',x:44,y:36,width:4,height:16,dirX:1,
    chamber:{x:48,y:24,width:40,height:40}};
  fill(s,44,20,48,48,M.STONE);fill(s,48,24,40,40,M.AIR);
  stampBiomeDevices(s,[m]);configureDepthGradient(s,3,'CORROSIVE');
  const d=new BiomeContraptions(s,[m]), O=()=>s.atmosphere.oxygenAt(57,42);
  const initial=O();a.ok(initial>=0.26&&initial<0.35);
  for(let i=0;i<45;i++){s.step();d.step();}
  a.ok(Math.abs(O()-initial)<0.035);a.equal(d.vents[0].opened,false);
  s.line(44,40,46,40,0,M.AIR);d.step();a.equal(d.vents[0].opened,false);
  for(let y=36;y<52;y++)s.line(44,y,47,y,0,M.AIR);
  d.step();a.equal(d.vents[0].opened,true);a.ok(O()<0.36,'opening does not replace gas instantly');
  let peak=0;
  for(let i=0;i<140;i++){s.step();d.step();peak=Math.max(peak,s.airflow.velocityX(50,38));}
  a.ok(peak>0.25,'fresh-air jet has real directed momentum');
  a.ok(O()>initial+0.12,'oxygen increased via field exchange');
});
