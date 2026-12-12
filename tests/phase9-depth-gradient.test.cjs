const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {sampleDepthField,configureDepthGradient}=require('../.test-build/gameplay/BiomeClimate');
const {BiomeContraptions}=require('../.test-build/gameplay/BiomeContraptions');
const {ecology}=require('../.test-build/gameplay/EnemyEcology');
const M=require('../.test-build/core/materials');

test('world-aligned climate: continuous endpoints, midpoint, biome offsets and physical caps',()=>{
  const sample=sampleDepthField;
  for(const [biome,offset] of Object.entries({
    MINES:0,FLOODED:-4,CORROSIVE:8,FOUNDRY:42,FROZEN_VAULT:-58,CRYSTAL_HALL:-6,
  })) {
    assert.equal(sample(1,0,biome).ambientTempC,18+offset);
    assert.equal(sample(4,480,biome).ambientTempC,118+offset);
    assert.equal(sample(4,959,biome).ambientTempC,134+offset);
  }
  assert.equal(sample(3,480,'MINES').ambientOxygen,0.78);
  assert.ok(Math.abs(sample(3,480,'MINES').ambientPressureAtm-1.58)<1e-12);
  assert.equal(sample(100,912,'MINES').ambientPressureAtm,3);
  assert.equal(sample(100,912,'MINES').ambientOxygen,0.28);
});

test('geothermal heat enters AIR only; water boils from real conduction, absent at shallow depth',()=>{
  function chamber(depth,biome,conduction) {
    const s=new SimulationEngine(32,32);
    configureDepthGradient(s,depth,biome);
    s.thermal.setDiffusionEnabled(conduction);
    s.world.set(16,16,M.WATER);
    for(let y=8;y<12;y++) for(let x=4;x<14;x++) s.world.set(x,y,M.ICE);
    return s;
  }
  const shallow=chamber(1,'MINES',true),deep=chamber(6,'FOUNDRY',true),
    isolated=chamber(6,'FOUNDRY',false),cold=chamber(1,'FROZEN_VAULT',true);
  for(let tick=0;tick<1100;tick++) {
    for(const s of [shallow,deep,isolated,cold]) s.thermal.step();
    if(tick===90) assert.equal(shallow.world.mat[10*32+8],M.ICE,'cold core of shallow bridge survives');
  }
  assert.equal(shallow.world.mat[528],M.WATER);
  assert.equal(deep.world.mat[528],M.STEAM);
  assert.equal(isolated.world.mat[528],M.WATER);
  assert.equal(isolated.world.temp[528],20);
  assert.equal(cold.world.mat[10*32+8],M.ICE);
  assert.ok(deep.world.depthGradient.boilingRise[16]>6);
  deep.world.clear();assert.equal(deep.world.depthGradient,undefined);
});

test('sealed O2 stays low; real broken crystal vent produces wind and imports oxygen',()=>{
  const s=new SimulationEngine(96,80),a=s.atmosphere,w=s.world;
  for(let y=24;y<56;y++) for(let x=32;x<68;x++){
    const wall=x<36||x>=64||y<28||y>=52;
    if(wall) w.set(x,y,x<36&&y>=32&&y<48?M.CRYSTAL:M.STONE);
  }
  a.seedChamber(36,28,28,24,0.30);
  configureDepthGradient(s,1,'CORROSIVE');
  const vent={kind:'vent',x:32,y:32,width:4,height:16,dirX:1,chamber:{x:36,y:28,width:28,height:24}};
  const devices=new BiomeContraptions(s,[vent]);
  let harm=0;
  ecology(s,{x:45,y:35,hurt:(n)=>{harm+=n;}},'CORROSIVE',45);
  assert.equal(harm,3);
  for(let t=0;t<45;t++){devices.step();s.step();}
  assert.ok(Math.abs(a.oxygenAt(42,38)-0.3)<0.01);
  for(let y=32;y<48;y++) for(let x=32;x<36;x++) s.brush(x,y,0,M.AIR);
  let wind=0;
  for(let t=0;t<90;t++){
    devices.step();s.step();
    wind=Math.max(wind,s.airflow.velocityX(38,34));
  }
  assert.ok(devices.vents[0].opened && wind>0.1);
  assert.ok(a.oxygenAt(42,38)>0.65);
});

test('oxygen-poor burning fuel consumes oxygen and actually switches to smolder',()=>{
  const s=new SimulationEngine(64,48),w=s.world,a=s.atmosphere;
  configureDepthGradient(s,7,'CORROSIVE');
  a.seedChamber(16,16,28,20,0.27);
  w.set(25,22,M.OIL);const i=22*64+25;
  w.temp[i]=285;w.flags[i]|=M.BURNING;
  assert.equal(a.react(25,22,i),true);
  assert.equal(w.flags[i]&M.BURNING,0);
  assert.ok(a.smolders>0&&a.fuelAt(25,22)>0);
});
