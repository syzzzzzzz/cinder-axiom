const test=require('node:test'),assert=require('node:assert/strict'),M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine'),{generateTower}=require('../.test-build/gameplay/TowerGen'),{BIOME_IDS}=require('../.test-build/gameplay/Biomes'),{pixelAABBBlocked}=require('../.test-build/gameplay/Player'),{Wands}=require('../.test-build/gameplay/Wands');
test('all six seeded towers: usable treasure and vertical shafts, registered seals, backed floors and safe spawn',()=>{
 const s=new SimulationEngine();
 for(const id of BIOME_IDS){
  const t=generateTower(s,'金井',6,id),world=s.world,at=(x,y)=>world.mat[y*1600+x];assert.equal(world.width,1600);assert.equal(world.height,960);
  assert.ok(t.rooms.length===12||t.rooms.length===15);assert.equal(t.chests.length,3);assert.equal(t.oneWayPlatforms.length,8);assert.equal(s.breaches.seals.length,t.weakPoints.length);
  for(const p of t.chests){assert.equal(at(p.x,p.y+5),M.STONE);assert.equal(pixelAABBBlocked(s,p.x-3,p.y-7,6,12),false);}
  for(const e of t.enemies)assert.ok(Math.hypot(e.x-t.spawn.x,e.y-t.spawn.y)>60);
  for(const p of t.weakPoints){assert.ok(p.width>=24&&p.width<=40);assert.equal(p.height,4);const x=p.x+(p.width>>1);
   assert.equal(at(x,p.y+2),p.material);assert.equal(at(x,p.y+6),M.AIR);assert.ok(world.bgColorRGBA[(p.y+2)*1600+x]);}
  for(const [x,y] of [[1533,320],[70,620]])for(let j=0;j<10;j++)assert.equal(at(x,y+j),M.AIR);
  assert.ok(!pixelAABBBlocked(s,t.spawn.x,t.spawn.y,6,12));assert.ok(!pixelAABBBlocked(s,t.exit.x,t.exit.y,6,12));
 }
});
test('one real fireball melts a frozen pressure plug and both liquids enter the lower chamber',()=>{
 const s=new SimulationEngine(),t=generateTower(s,'5B',6,'FROZEN_VAULT'),spot=t.testSpot,g=t.weakPoints[0],w=new Wands();w.startAbyssKit();w.configure(0,'NONE','FIREBALL');
 s.setActiveWindow(spot.x-80,spot.y-50,spot.x+80,spot.y+60);const seen=new Set();
 for(let i=0;i<190;i++){w.step(s,spot.x+3,spot.y+6,spot.aimX,spot.aimY,i===0);s.step();
  for(let x=g.x-12;x<=g.x+g.width+12;x++)seen.add(s.world.mat[(g.y+22)*1600+x]);}
 assert.equal(w.casts,1);assert.ok(seen.has(M.WATER));assert.ok(seen.has(M.OIL));assert.ok(s.isBreachKill(g.x+5,g.y+95));
});
test('deterministic rooms, traps and enemies; crude changes all natural water, including ice-capped chambers',()=>{
 const s=new SimulationEngine(),gen=(seed,terms=[])=>generateTower(s,seed,8,'FROZEN_VAULT',terms);
 const a=gen('phase'),gates=a.weakPoints;assert.deepEqual(gen('phase'),a);assert.notDeepEqual(gen('other').weakPoints,gates);
 const t=gen('phase',['CRUDE_SURGE']);assert.ok(!s.world.mat.includes(M.WATER));assert.ok(t.pools.every(p=>p.material===M.OIL));
});
test('live frozen-vault spell, terrain, AI and loot integrate into a real breach kill',()=>{
 const {DungeonLab}=require('../.test-build/gameplay/DungeonLab'),{WizardLab}=require('../.test-build/gameplay/WizardLab');
 const s=new SimulationEngine(),w=new WizardLab(),d=new DungeonLab(s,w);
 d.start('MININOITA-5B',{large:true});d.jump(6,'FROZEN_VAULT',['PERPETUAL_DARKNESS']);
 const owned=w.wands.slots[0];
 assert.ok(owned.rig);
 assert.equal(w.wands.configure(0,'NONE','FIREBALL'),false);
 assert.ok(w.wands.withDemoFireball(0,()=>{w.fireTap=true;s.step();d.step();}));
 assert.equal(w.wands.slots[0],owned);
 let reward=false;for(let tick=0;tick<480&&!reward;tick++){s.step();d.step();reward=d.enemies.notices.some(p=>p.text==='BREACH KILL! +3x GOLD');}
 assert.ok(reward);assert.ok(d.enemies.envKills>=1);assert.equal(w.wands.casts,1);assert.ok(w.player.hp>0);
});
