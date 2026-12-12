const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { configureDepthGradient } = require('../.test-build/gameplay/BiomeClimate');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { RigidBodySystem } = require('../.test-build/physics/RigidBody2D');
const M = require('../.test-build/core/materials');
const at = (w,x,y) => y*w.width+x;
const count = (w,m) => w.mat.reduce((n,v)=>n+Number(v===m),0);
const paint = (s,x,y,m,t) => {
  s.world.set(x,y,m);
  if (t !== undefined) s.world.temp[at(s.world,x,y)] = t;
  s.dirty.paint(x,y);
};
const ticks = (s,n) => { for (let i=0;i<n;i++) s.step(); };
const fill = (s,x0,y0,x1,y1,m) => {
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) paint(s,x,y,m);
};

test('property table covers each registered ID exactly once; specified transitions have hysteresis',()=>{
  const ids = new Set(), symbols = new Set();
  for(const [i,p] of M.properties.entries()){
    assert.equal(p.id,i); assert.ok(!ids.has(i) && !symbols.has(p.symbol));
    ids.add(i); symbols.add(p.symbol);
    for(const k of ['density','heatCapacity','thermalConductivity','viscosity','fractureStrength','oxygenDemand',
      'acidResistance','volatility','combustionEnthalpy','electricalConductivity']) {
      assert.ok(Number.isFinite(p[k]) && p[k]>=0, p.symbol+'.'+k);
    }
    for(const k of ['meltTo','freezeTo','boilTo','condenseTo']){
      assert.ok(p[k]===null || M.properties[p[k]]);
    }
    if(p.meltTo!==null) assert.ok(p.meltTemp>M.properties[p.meltTo].freezeTemp);
    if(p.boilTo!==null) assert.ok(p.boilTemp>M.properties[p.boilTo].condenseTemp);
  }
  assert.equal(ids.size,M.MATERIAL_COUNT);
  assert.ok(M.density[M.ICE]<M.density[M.WATER] && M.density[M.OIL]<M.density[M.WATER]);
  assert.deepEqual(M.properties.filter(p=>p.selfOxidizing).map(p=>p.id).sort((a,b)=>a-b),[M.GUNPOWDER,M.THERMITE]);
});

test('every liquid and grain sinks through each deep gas/fire medium with whole-packet swaps, even after gas advection',()=>{
  const s = new SimulationEngine(7,13), w=s.world;
  for(const p of M.properties.filter(p=>p.phase==='LIQUID'||p.phase==='POWDER')){
    for(const gas of [M.STEAM,M.SMOKE,M.FIRE,M.SPARK,M.ACID_GAS,M.CARBON_DIOXIDE,M.COLD_NITROGEN,M.HYDROGEN]){
      fill(s,0,0,6,12,M.STONE); fill(s,3,1,3,11,gas); paint(s,3,1,p.id);
      const src=at(w,3,1);
      w.temp[src]=99; w.tempFraction[src]=.375; w.phaseHeat[src]=.125;
      w.acidStrength[src]=81; w.moisture[src]=123; w.charge[src]=981; w.life[src]=23; w.burn[src]=12;
      for(let n=0;n<48;n++) {
        const i=w.mat.indexOf(p.id),y=Math.floor(i/w.width);
        if(y===11)break;
        w.flags[i]&=~M.MOVED; w.flags[i+w.width]|=M.MOVED;
        s.ticks++; s.cell(3,y,1);
      }
      const dest=at(w,3,11);
      assert.equal(w.mat[dest],p.id,p.symbol+' over '+M.properties[gas].symbol);
      assert.equal(count(w,gas),10);
      assert.deepEqual([w.temp[dest],w.tempFraction[dest],w.phaseHeat[dest],w.acidStrength[dest],
        w.moisture[dest],w.charge[dest],w.life[dest],w.burn[dest]],[99,.375,.125,81,123,981,23,12]);
    }
  }
});

test('cold nitrogen and carbon dioxide settle in air, warmed nitrogen and hydrogen rise',()=>{
  for(const [m,t,dir] of [[M.COLD_NITROGEN,-120,1],[M.COLD_NITROGEN,30,-1],
    [M.CARBON_DIOXIDE,20,1],[M.HYDROGEN,20,-1]]){
    const s = new SimulationEngine(7,14),w=s.world;
    paint(s,3,6,m,t); s.cell(3,6,1); assert.equal(w.mat[at(w,3,6+dir)],m);
  }
});

test('ice melts above oil, crosses intervening smoke and ends below all surviving oil in an actual column',()=>{
  const s=new SimulationEngine(9,20),w=s.world;
  fill(s,2,1,2,17,M.GLASS); fill(s,4,1,4,17,M.GLASS); paint(s,3,17,M.GLASS);
  fill(s,3,11,3,16,M.OIL); fill(s,3,7,3,10,M.SMOKE); paint(s,3,6,M.ICE,80);
  ticks(s,36);
  assert.equal(w.mat[at(w,3,16)],M.WATER);
  assert.equal(count(w,M.OIL),6); assert.equal(count(w,M.WATER),1);
});

test('vaporization lifts an actual hot oil packet only through an open roof; no duplicated oil',()=>{
  function run(open){
    const s=new SimulationEngine(5,8),w=s.world;
    fill(s,0,0,4,7,M.GLASS);
    if(open) paint(s,2,2,M.AIR);
    paint(s,2,3,M.OIL,180); paint(s,2,4,M.OIL,180); paint(s,2,5,M.WATER,165);
    s.step();
    let airborne=0, lifted=false;
    for(let k=0;k<s.particles.count;k++){
      const j=s.particles.active[k];
      if(s.particles.mat[j]===M.OIL){airborne++;lifted ||= s.particles.y[j]<3 && s.particles.vy[j]<0;}
    }
    return {lifted,oil:count(w,M.OIL)+airborne,gas:count(w,M.STEAM),vaporized:s.frameEvents.vaporizeCount};
  }
  const vent=run(true), capped=run(false);
  assert.deepEqual(vent,{lifted:true,oil:2,gas:1,vaporized:1});
  assert.deepEqual(capped,{lifted:false,oil:2,gas:1,vaporized:1});
});

test('melting the sole load-bearing support uses the live 12B listener and drops the ceramic lintel',()=>{
  const s=new SimulationEngine(32,40),w=s.world;
  fill(s,9,8,18,10,M.CERAMIC); fill(s,14,11,14,39,M.ICE);
  for(let y=11;y<40;y++) w.temp[at(w,14,y)]=200;
  const scene=new GameStructures(s); scene.bind(true);
  let warned=false, fell=false;
  for(let n=0;n<100;n++) {
    s.step(); scene.step();
    warned ||= scene.snapshot().stressWarnings>0;
    fell ||= !!scene.bodies?.bodies.some(b=>b.y>17);
  }
  assert.ok(warned && fell); assert.ok(scene.snapshot().collapsedComponents>=1);
  assert.notEqual(w.mat[at(w,9,8)],M.CERAMIC);
});

test('dry wood floats at the waterline; a sealed pool keeps every original water packet',()=>{
  const s=new SimulationEngine(40,48),w=s.world,r=new RigidBodySystem(w,s.dirty);
  fill(s,0,47,39,47,M.STONE); fill(s,0,22,39,46,M.WATER);
  fill(s,13,7,20,10,M.WOOD);
  const ids=[];
  for(let i=0;i<w.size;i++) if(w.mat[i]===M.WOOD) ids.push(i);
  assert.ok(r.extract(ids)>=1);
  for(let n=0;n<180;n++)r.step();
  assert.equal(r.count,1); assert.ok(r.bodies[0].y>20 && r.bodies[0].y<27);
  assert.equal(count(w,M.WATER),40*25);
});

test('climate deadband keeps at least 90% of quiet Depth 1 chunks asleep after 300 ticks',()=>{
  const s=new SimulationEngine(320,128);
  configureDepthGradient(s,1,'MINES');
  ticks(s,300);
  assert.ok(s.chunks.sleepingChunkRatio>=.90);
  s.brush(128,63,1,M.WATER);
  assert.ok(s.chunks.isAwake(128,63));
});

test('acid selects carbonate vs iron vs inert dielectric by substrate, not generic solid phase',()=>{
  function expose(material){
    const s=new SimulationEngine(5,5),w=s.world;
    fill(s,0,0,4,4,M.GLASS); paint(s,2,2,material);paint(s,2,1,M.ACID);
    ticks(s,128);
    return {solid:w.mat[at(w,2,2)],h:count(w,M.HYDROGEN),co2:count(w,M.CARBON_DIOXIDE)};
  }
  assert.equal(expose(M.METAL).h,1);
  assert.equal(expose(M.ROCK).co2,1);
  assert.equal(expose(M.STONE).co2,0);
  for(const m of [M.GLASS,M.CRYSTAL,M.PRISM_CRYSTAL]) {
    assert.deepEqual(expose(m),{solid:m,h:0,co2:0});
  }
});

test('molten silicate cools into a distinct refractive dielectric; heating dry clay does not create more water',()=>{
  const s=new SimulationEngine(1,1),w=s.world;
  paint(s,0,0,M.SAND,1850); s.step();
  assert.equal(w.mat[0],M.MOLTEN_GLASS);
  w.temp[0]=1100; s.dirty.paint(0,0); s.step();
  assert.equal(w.mat[0],M.GLASS); assert.equal(w.lightMetaRGBA[0]>>>24,28);
  const clay=new SimulationEngine(7,7);
  fill(clay,0,0,6,6,M.GLASS);paint(clay,3,3,M.MUD,800);paint(clay,3,2,M.AIR);
  for(let n=0;n<60 && !count(clay.world,M.CERAMIC);n++){
    clay.thermal.depositEnergy(3,3,200);
    clay.step();
  }
  assert.equal(count(clay.world,M.CERAMIC),1);
  assert.equal(count(clay.world,M.STEAM)+count(clay.world,M.WATER),1);
});

test('quench retains sensible heat and four-field state survives rigid extraction and deposition',()=>{
  const s=new SimulationEngine(15,20),w=s.world;
  paint(s,8,10,M.LAVA); paint(s,8,9,M.WATER); s.step();
  const shell=w.mat.indexOf(M.OBSIDIAN);
  assert.ok(shell>=0 && w.temp[shell]>300); assert.equal(count(w,M.STEAM),1);
  const b=new SimulationEngine(36,28),grid=b.world,rigid=new RigidBodySystem(grid,b.dirty),ids=[];
  fill(b,0,26,35,27,M.STONE); fill(b,10,3,17,6,M.CERAMIC);
  const payload=(i)=>[grid.moisture[i],grid.acidStrength[i],grid.tempFraction[i],grid.phaseHeat[i]].join('/');
  for(let i=0;i<grid.size;i++) if(grid.mat[i]===M.CERAMIC){
    ids.push(i); grid.moisture[i]=i%255; grid.acidStrength[i]=i%43;grid.tempFraction[i]=.25;grid.phaseHeat[i]=.5;
  }
  const orig=ids.map(payload).sort();
  assert.ok(rigid.extract(ids)>=1);
  for(let t=0;t<250 && rigid.count;t++)rigid.step();
  assert.equal(rigid.settled,1);
  const restored=[];
  for(let i=0;i<grid.size;i++)if(grid.mat[i]===M.CERAMIC)restored.push(payload(i));
  assert.deepEqual(restored.sort(),orig);
});

test('a gas-filled level chute does not dam water before a remote outlet',()=>{
  for(const m of [M.AIR,M.CARBON_DIOXIDE]){
    const s=new SimulationEngine(12,8),w=s.world;
    fill(s,0,0,11,7,M.GLASS); fill(s,2,3,9,3,m); fill(s,9,4,9,6,m);paint(s,2,3,M.WATER);
    const packets=count(w,m);
    ticks(s,120);
    assert.equal(w.mat[at(w,9,6)],M.WATER,M.properties[m].symbol+' chute');
    assert.equal(count(w,m),packets);
    assert.equal(s.chunks.activeChunks,0,'a settled column and sealed chute must sleep');
  }
});

test('a quenched wall remains opaque and has no dark-to-bright flicker over sixty frame uploads',()=>{
  const {LightField}=require('../.test-build/render/LightField');
  const s = new SimulationEngine(9,11), w=s.world, x=4, y=7, i=at(w,x,y);
  fill(s,0,0,8,10,M.GLASS);
  paint(s,x,y,M.LAVA,1120); paint(s,x,y-1,M.WATER,20);
  const field=new LightField(w,s.particles); field.resize(w.width,w.height);
  s.step(); assert.equal(w.mat[i],M.OBSIDIAN);
  let previous=Infinity, first=-1;
  for(let t=0;t<60;t++) {
    field.refresh();
    const j=i*4, r=field.meta[j];
    if(t===0) first=r;
    assert.ok(r<=previous+1,'a cooling shell must not flash bright again');
    assert.equal(field.meta[j+3],M.meta(M.OBSIDIAN)>>>24);
    assert.equal(w.mat[i],M.OBSIDIAN);
    previous=r; s.step();
  }
  assert.ok(first>0 && previous<first);
});

test('acid-produced hydrogen is the same real atmosphere-limited fuel as its standalone material',()=>{
  const s=new SimulationEngine(11,11),w=s.world,i=at(w,5,5);
  fill(s,0,0,10,10,M.GLASS); paint(s,5,5,M.METAL); paint(s,5,6,M.ACID);
  for(let t=0;t<180 && w.mat[i]!==M.HYDROGEN;t++) s.step();
  assert.equal(w.mat[i],M.HYDROGEN);
  fill(s,0,0,10,4,M.AIR); s.atmosphere.oxygen.fill(0);
  s.chemistry.ignite(i); assert.equal(w.flags[i]&M.BURNING,0);
  s.atmosphere.oxygen.fill(1);
  const impulse=s.airflow.impulse.bind(s.airflow), events=[];
  s.airflow.impulse=(x,y,r,p)=>{events.push({x,y,p});impulse(x,y,r,p);};
  s.chemistry.ignite(i); assert.ok(w.flags[i]&M.BURNING);
  for(let t=0;t<120 && w.mat[i]===M.HYDROGEN;t++) { w.flags[i]&=~M.MOVED; s.chemistry.cell(5,5); }
  assert.equal(w.mat[i],M.STEAM);
  assert.ok(events.some(e=>e.x===5 && e.y===5 && e.p>0));
});
