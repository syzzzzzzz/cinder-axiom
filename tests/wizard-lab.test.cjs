const test=require('node:test'),a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {LightField}=require('../.test-build/render/LightField');
const M=require('../.test-build/core/materials');
test('5A training course: cross the steps, catch fire on oil, then land in water and rinse it off',()=>{
 const s=new SimulationEngine(),game=new WizardLab();s.lab(7);
 function take(n,right,thrust){game.input.right=right;game.input.thrust=thrust;for(let i=0;i<n;i++){s.step();game.step(s);}}
 take(55,true,false);take(12,false,false);a.ok(game.player.x>100);a.ok(game.player.stains.oiled>20);
 take(6,false,true);a.ok(game.player.stains.burning>20);
 take(17,true,true);take(55,false,false);
 a.ok(game.player.x>143&&game.player.x<221);a.ok(game.player.stains.wet>20);a.equal(game.player.stains.burning,0);
 a.ok(game.player.hp>0);a.ok(game.target.wet>15);
});
test('5A lantern enters the same light metadata as spell and world emitters, without becoming terrain',()=>{
 const s=new SimulationEngine(),game=new WizardLab();s.lab(7);
 const f=new LightField(s.world,s.particles);f.refresh();game.light(f);
 const x=game.player.x+3,y=game.player.y+6,k=(y*M.W+x)*4;
 a.ok(f.meta[k]>220&&f.meta[k+1]>100);a.equal(f.meta[k+3],0);a.equal(s.world.mat[y*M.W+x],M.AIR);
});
