const test=require('node:test'),a=require('node:assert/strict'),M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine'),{generateFloor}=require('../.test-build/gameplay/WorldGen'),{Player,pixelAABBBlocked}=require('../.test-build/gameplay/Player');
test('layout and cell fingerprint reproduce exactly; seed changes geology',()=>{
 const s=new SimulationEngine();const layout=generateFloor(s,'水晶',2),cells=s.world.mat.slice();
 a.deepEqual(generateFloor(s,'水晶',2),layout);a.deepEqual(s.world.mat,cells);
 generateFloor(s,'other',2);a.notDeepEqual(s.world.mat,cells);
});
test('each ecology has its signature and a walkable drop to the exit',()=>{
 const s=new SimulationEngine(),p=new Player();
 for(const seed of ['MININOITA-5B','a','石','empty','zigzag','42','0001','尾'])for(let f=1;f<=4;f++){
  const {spawn,exit,enemies}=generateFloor(s,seed,f);
  for(const m of [[M.WATER,M.WOOD,M.OIL],[M.OIL,M.WATER,M.GUNPOWDER],[M.ACID,M.METAL],[M.LAVA,M.OBSIDIAN]][f-1])a.ok(s.world.mat.includes(m));
  a.ok(enemies.length>=5);for(const e of enemies)a.ok(Math.hypot(Math.max(0,Math.abs(e.x-spawn.x)-6),Math.max(0,Math.abs(e.y-spawn.y)-12))>=60);a.ok(!pixelAABBBlocked(s,spawn.x,spawn.y,6,12));
  p.reset(spawn.x,spawn.y);const right=spawn.x<exit.x;let arrived=false;
  for(let t=0;t<370;t++){if(seed==='MININOITA-5B')s.step();p.step(s,{right,left:!right,thrust:false});if(p.x+6>exit.x&&p.x<exit.x+exit.width&&p.y+12>exit.y&&p.y<exit.y+exit.height){arrived=true;break;}}
  a.ok(arrived,seed+' floor '+f+' stuck '+p.x+','+p.y);a.ok(p.hp>0);
 }
});
test('suspended oil cistern has stone sides, a two-cell wooden plug, and spills through a breach',()=>{
 const s=new SimulationEngine();generateFloor(s,'MININOITA-5B',2);
 const x=M.W-1-97,at=(i,j)=>s.world.mat[j*M.W+i];
 let y=1;while(y<M.H-3&&!(at(x,y-1)===M.OIL&&at(x,y)===M.WOOD&&at(x,y+1)===M.WOOD))y++;
 a.ok(y<M.H-3);a.equal(at(x+12,y-2),M.STONE);a.equal(at(x,y+2),M.AIR);
 for(let dx=-2;dx<=2;dx++)for(let dy=0;dy<2;dy++)s.world.set(x+dx,y+dy,M.AIR);
 let spill=false;for(let i=0;i<15;i++){s.step();if(at(x,y+4)===M.OIL)spill=true;}
 a.ok(spill,'stored oil reaches tiles below the released plug');
});
