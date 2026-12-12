const test=require('node:test'),a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {DungeonFixtures}=require('../.test-build/gameplay/DungeonFixtures');
const {generateTower}=require('../.test-build/gameplay/TowerGen');
const {LightField}=require('../.test-build/render/LightField');
const M=require('../.test-build/core/materials');
test('brazier produces real FIRE, burns oil and stops emitting when its lamp is shattered',()=>{
 const s=new SimulationEngine(),w=s.world,f=new LightField(w,s.particles);
 const site={x:70,y:86,anchorX:70,anchorY:87,material:M.GLASS,phase:0,kind:'brazier'};
 const fixture=new DungeonFixtures(w,[site]),i=site.y*w.width+site.x;
 w.set(site.anchorX,site.anchorY,site.material);
 fixture.step(s,0,0);a.equal(w.mat[i],M.FIRE);
 f.refresh();fixture.light(f,0);a.equal(f.pointCount,1);
 for(let t=0;t<12;t++)s.step();
 a.ok(w.mat.some(m=>m===M.FIRE),'real flame participates in gas motion');
 w.set(site.x,site.y,M.OIL);s.ticks=39;fixture.step(s,0,0);
 a.equal(w.mat[i],M.OIL);a.ok(w.flags[i]&M.BURNING);
 s.explodeFromSpell(site.anchorX,site.anchorY,4,2);
 a.notEqual(w.mat[site.anchorY*w.width+site.anchorX],site.material);
 w.set(site.x,site.y,M.AIR);
 for(let t=0;t<70;t++){s.ticks++;fixture.step(s,0,0);}
 a.equal(w.mat[i],M.AIR);
 f.refresh();fixture.light(f,78);a.equal(f.pointCount,0);
});
test('ordinary floor one is lit in the entrance, but endless blackout extinguishes its fixtures',()=>{
 const s=new SimulationEngine(),t=generateTower(s,'MININOITA-5B',1,'MINES'),w=s.world;
 const visible=t.fixtures.filter(f=>f.x<480&&f.y<270);
 a.ok(visible.length>=4,'several fixtures in the actual default viewport');
 const r=new DungeonFixtures(w,visible),field=new LightField(w,s.particles);
 field.refresh();r.light(field,0);a.ok(field.pointCount>=4);
 field.refresh();r.light(field,0,true);a.equal(field.pointCount,0);
 for(let i=0;i<65;i++){s.ticks++;r.step(s,0,0,true);}
 a.ok(visible.every(f=>w.mat[f.y*w.width+f.x]===M.AIR));
});
