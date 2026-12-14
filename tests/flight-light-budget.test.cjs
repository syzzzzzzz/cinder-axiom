const test=require('node:test'),assert=require('node:assert/strict');
const {LightBudget}=require('../.test-build/render/LightBudget');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {playerPuppet}=require('../.test-build/gameplay/PlayerPuppet');
test('motion tier begins immediately, stays through seams, restores detail after motion, and resets on exit',()=>{
 const b=new LightBudget();
 assert.equal(b.update(1000,16.7,true,false),false);
 assert.equal(b.update(1017,17,true,true),true);
 assert.equal(b.update(1120,16.7,true,false),true);
 assert.equal(b.update(1205,16.7,true,false),false);
 assert.equal(b.update(1221,16,true,true),true);
 assert.equal(b.update(1225,16,false,true),false);
 assert.equal(b.update(1230,16,true,false),false);
});
test('sustained slow frames lower budget without a single hitch permanently changing quality',()=>{
 const b=new LightBudget();
 for(let i=0;i<3;i++)assert.equal(b.update(1000+i*30,30,true,false),false);
 assert.equal(b.update(1090,30,true,false),true);
 assert.equal(b.update(1800,16,true,false),true);
 assert.equal(b.update(1850,16,true,false),false);
});
test('real mine flight scrolls the camera and shows cool visual particles; lighting tier preserves the physics trace',()=>{
 function fly(adaptive){
  const sim=new SimulationEngine(),w=new WizardLab(),d=new DungeonLab(sim,w),budget=new LightBudget();
  d.start('MININOITA-5B',{large:true});
  const trace=[];let low=0,minY=w.player.y,maxSpray=0,maxCam=0,lastX=0,lastY=0;
  for(let n=0;n<210;n++){
   w.input.right=true;
   w.input.thrust=(n>=32&&n<62)||(n>=95&&n<135)||n>=178;
   d.updateWindow();sim.step();d.step();
   const cameraMoved=lastX!==d.camera.x||lastY!==d.camera.y;
   if(adaptive)low+=+budget.update(n*1000/60,1000/60,true,cameraMoved||w.player.jetting);
   lastX=d.camera.x;lastY=d.camera.y;
   minY=Math.min(minY,w.player.y);maxCam=Math.max(maxCam,d.camera.x);
   const ink=playerPuppet(w.player).ink;
   maxSpray=Math.max(maxSpray,+ink.kind.some((kind,i)=>kind===5&&ink.life[i]>0));
   trace.push([w.player.x,w.player.y,w.player.hp,w.player.stamina,lastX,lastY]);
  }
  assert.ok(maxCam>=30);assert.ok(minY<75);assert.ok(maxSpray>0);assert.ok(w.player.hp>0);
  if(adaptive)assert.ok(low>=90);
  return trace;
 }
 assert.deepEqual(fly(true),fly(false));
});
test('ULTRA and HIGH keep full RC while moving; BALANCED and LOW still use motion downgrade',()=>{
 const {shouldDowngradeMotionLight}=require('../.test-build/render/LightBudget');
 assert.equal(shouldDowngradeMotionLight('ULTRA',true),false);
 assert.equal(shouldDowngradeMotionLight('HIGH',true),false);
 assert.equal(shouldDowngradeMotionLight('BALANCED',true),true);
 assert.equal(shouldDowngradeMotionLight('LOW',true),true);
 assert.equal(shouldDowngradeMotionLight('BALANCED',false),false);
});
