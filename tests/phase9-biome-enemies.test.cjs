const test = require('node:test'), assert = require('node:assert/strict');
const out=process.env.MININOITA_TEST_BUILD || '../.test-build';
const {SimulationEngine}=require(out+'/core/SimulationEngine'), M=require(out+'/core/materials');
const {Player}=require(out+'/gameplay/Player'), {Enemies}=require(out+'/gameplay/Enemies');
const {BIOMES}=require(out+'/gameplay/Biomes');
const view={x:0,y:0,width:180,height:128}, idle={left:false,right:false,thrust:false};
function scene(kind,biome,x=34,px=90) {
  const s=new SimulationEngine(180,128),p=new Player(),army=new Enemies(),cues=[];
  s.world.mat.fill(M.AIR);
  for(let i=0;i<180;i++)s.world.set(i,100,M.STONE);
  army.reset([{kind,x,y:80}]);const e=army.targets[0];e.y=100-e.height;e.timer=0;
  p.reset(px,100-p.height);army.onWarning=k=>cues.push(k);
  return {s,p,army,e,cues,run:n=>{while(n--)army.step(s,p,view,biome);}};
}
const count=(a,fn)=>a.reduce((n,v)=>n+Number(fn(v)),0);
test('six biomes each own four unique combatants',()=>{
  const roster=Object.values(BIOMES).map(b=>b.enemies);
  assert.ok(roster.every(pair=>pair.length===4));assert.equal(new Set(roster.flat()).size,24);
});
test('arc drone requires both a visible target and live water; drained basin stays quiet',()=>{
  for(const mode of ['wet','drained','blocked']){
    const {s,run,cues}=scene('ARC_DRONE','FLOODED');
    if(mode!=='drained') for(let x=79;x<113;x++)s.world.set(x,98,M.WATER);
    if(mode==='blocked')for(let y=0;y<100;y++)s.world.set(72,y,M.STONE);
    run(41);assert.equal(count(s.world.flags,v=>v!==0),0);
    run(8);
    assert.equal(count(s.world.flags,v=>v!==0)>0,mode==='wet');
    assert.equal(cues.length>0,mode!=='blocked');
  }
});
test('gas stalker loses its sprint and chemical attack after ventilation',()=>{
  const trial=o=>{
    const {s,p,e,run}=scene('GAS_STALKER','CORROSIVE',34,100);
    s.atmosphere.oxygen.fill(o); run(8);const pos=e.x;
    p.x=e.x+12;run(37);return {pos,hp:p.hp,gas:count(s.world.mat,v=>v===M.ACID_GAS)};
  };
  const low=trial(0.16),fresh=trial(0.85);
  assert.ok(low.pos>fresh.pos+6);assert.ok(low.hp<fresh.hp);assert.ok(low.gas>fresh.gas);
});
test('ice charger telegraphs then shoves; frozen ground retains momentum and a brittle fall hurts',()=>{
  const {p,s,run,cues}=scene('ICE_CHARGER','FROZEN_VAULT',34,69);
  run(43);assert.equal(p.hp,100);assert.ok(cues.length);
  run(17);assert.ok(p.hp<100);assert.ok(p.vx>3);
  function slide(m){
    for(let x=0;x<180;x++)s.world.set(x,100,m);
    p.reset(52,100-p.height);p.vx=1.5;for(let i=0;i<10;i++)p.step(s,idle);return p.x;
  }
  assert.ok(slide(M.ICE)>slide(M.STONE)+6);
  p.reset(52,4);p.stains.brittleTicks=170;
  for(let i=0;i<70;i++)p.step(s,idle);
  assert.equal(p.lastDamageSource,'脆化坠落');
});
test('prism combatants really split at a crystal and do not attack through opaque rock',()=>{
  for(const [kind,tell] of [['PRISM_TURRET',48],['CRYSTAL_SPIRIT',33]]){
    for(const mat of [M.PRISM_CRYSTAL,M.STONE]){
      const {s,p,army,run}=scene(kind,'CRYSTAL_HALL');
      for(let y=0;y<100;y++)s.world.set(64,y,mat);
      run(tell-1);assert.equal(p.hp,100);run(1);
      const beams=army.specialists.rays;
      assert.equal(beams.length,mat===M.STONE?0:1);
      if(beams.length)assert.equal(beams[0].data.filter(ray=>ray.depth===1).length,3);
    }
  }
});
test('foundry mason erects a grounded destructible wall rather than a projectile decal',()=>{
  const {s,run}=scene('MASON_GOLEM','FOUNDRY');
  run(85);let blocks=0;
  for(let y=80;y<100;y++)for(let x=94;x<126;x++)if(s.world.mat[y*180+x]===M.STONE)blocks++;
  assert.ok(blocks>=60,'foundry wall cells: '+blocks);
});
