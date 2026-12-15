const t=require('node:test'),a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {BIOME_IDS}=require('../.test-build/gameplay/Biomes');
const {MUTATOR_IDS}=require('../.test-build/gameplay/Mutators');
const M=require('../.test-build/core/materials');
t('large jump path supports every biome and mutation plus cropped real-world simulation',()=>{
 const s=new SimulationEngine(),d=new DungeonLab(s,new WizardLab());d.start('TOWER-6',{large:true});
 for(let i=0;i<BIOME_IDS.length;i++){
  d.jump(7+i,BIOME_IDS[i],[MUTATOR_IDS[i]]);
  a.equal(s.world.width,1600);a.equal(s.world.height,960);
  a.equal(d.tower.biomeId,BIOME_IDS[i]);a.deepEqual(d.run.mutatorIds,[MUTATOR_IDS[i]]);
  a.ok(d.tower.rooms.length>=12&&d.tower.rooms.length<=15);a.ok(d.tower.weakPoints.length>=8);
  d.updateWindow();s.step();d.step();
 }
});
t('core choice is voluntary and endless descent retains current gear and purse',()=>{
 const s=new SimulationEngine(),d=new DungeonLab(s,new WizardLab());d.start('LIFTOFF',{large:true});
 d.jump(4,'MINES',[]);d.wizard.wands.slots[0].name='试炼';
 d.run.addLoot(62,7,3);
 const e=d.layout.exit;d.wizard.player.reset(e.x,e.y);
 a.ok(d.overExit);a.equal(d.run.state,'playing');
 a.equal(d.enter(),true);a.equal(d.run.state,'choice');
 a.equal(d.enterAbyss(),true);a.equal(d.run.floor,5);a.equal(d.run.gold,62);a.equal(d.wizard.wands.slots[0].name,'试炼');
 d.jump(10,'CRYSTAL_HALL');a.equal(d.run.mutatorIds.length,2);
 d.jump(4,'FOUNDRY',[]);d.wizard.player.reset(d.layout.exit.x,d.layout.exit.y);d.enter();
 a.equal(d.finishStandard(),true);a.equal(d.run.state,'victory');
});
t('frozen tower training spill uses real fireball, gravity, ring attribution and cross-camera lifecycle',()=>{
 const s=new SimulationEngine(),d=new DungeonLab(s,new WizardLab());d.start('TEST-5B',{large:true});
 d.jump(6,'FROZEN_VAULT',[]);
 const w=s.world,p=d.wizard.player,spot=d.tower.testSpot,weak=d.tower.weakPoints[0],bottom=weak.y+12;
 a.equal(w.mat[weak.y*w.width+weak.x+3],M.ICE);
 const {wizard}=d, owned=wizard.wands.slots[0];
 wizard.aimX=spot.aimX;wizard.aimY=spot.aimY;
 a.ok(wizard.wands.withDemoFireball(0,()=>{wizard.fireTap=true;d.updateWindow();s.step();d.step();}));
 a.equal(wizard.wands.slots[0],owned);
 let runoff=0,hot=false;
 for(let i=0;i<220;i++){
  d.updateWindow();s.step();d.step();
  if(s.isBreachKill(weak.x+weak.width/2,bottom+50))hot=true;
  let water=0,oil=0;
  for(let y=bottom;y<Math.min(w.height,weak.y+165);y++)for(let x=weak.x-19;x<weak.x+weak.width+19;x++){
   const m=w.mat[y*w.width+x];if(m===M.WATER)water++;if(m===M.OIL)oil++;
  }
  runoff=Math.max(runoff,water+oil);
 }
 a.ok(runoff>30,`runoff ${runoff} after aiming from ${spot.x},${spot.y}`);
 a.ok(hot,'real opening should be attributed to spell');
 a.ok(p.hp>=0);
});
