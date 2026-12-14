const test=require('node:test'),a=require('node:assert/strict');
const {takeAscension}=require('../.test-build/gameplay/Ascension');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');

test('rogue integration: overlapping a portal is inert until explicit input; all four real floors and final summary',()=>{
 const sim=new SimulationEngine(),game=new DungeonLab(sim,new WizardLab());game.start('MININOITA-5B');
 for(let floor=1;floor<=4;floor++){
  a.equal(game.run.floor,floor);
  const p=game.wizard.player,options=game.wizard.input;
  options.right=floor%2===1;options.left=!options.right;
  let elapsed=0;
  for(;elapsed<650&&!game.overExit&&game.run.state==='playing';elapsed++){
   sim.step();game.step();
   if(game.run.state==='ascend'){
    a.equal(new Set(game.run.ascension.offers).size,3);
    a.equal(takeAscension(game,0),true);
    a.equal(game.run.state,'playing');
    // Choosing consumes held movement. A player presses the direction again after the modal.
    options.right=floor%2===1;options.left=!options.right;
   }
  }
  a.ok(game.overExit,`floor ${floor}, state ${game.run.state}, HP ${p.hp}, pos ${p.x},${p.y}, steps ${elapsed}`);
  a.equal(game.run.state,'playing');
  a.equal(game.enter(),true);
  if(floor<4){
   a.equal(game.run.state,'rest');a.equal(game.run.choices.length,3);
   a.equal(game.choose(0),true);
   a.equal(game.descend(),true);
  }
 }
 a.equal(game.run.state,'victory');
 const v=game.run.summary(game.wizard.wands);
 a.equal(v.seed,'MININOITA-5B');a.equal(v.floor,4);a.ok(v.seconds>0);a.equal(v.wands.length,2);
 for(const slot of v.wands) a.ok(slot.modifier && slot.projectile && slot.amplifier);
});
