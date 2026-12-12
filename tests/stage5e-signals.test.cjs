const test=require('node:test'),a=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Player}=require('../.test-build/gameplay/Player');
test('material cues follow destruction and phase changes, not painting or elapsed frames',()=>{
 const s=new SimulationEngine(64,64),c=s.materialAudio;
 s.brush(10,10,1,M.WOOD);s.brush(10,10,1,M.AIR);a.equal(c.woodBreak,0);
 s.world.set(16,16,M.ICE);s.world.temp[16*64+16]=80;s.dirty.paint(16,16);s.step();a.equal(c.iceMelt,1);
 s.world.set(32,32,M.CRYSTAL);s.world.set(33,32,M.ICE);
 a.equal(s.explosions.shatter(32,32,4),2);s.explosions.shatter(32,32,4);
 a.equal(c.iceShatter,1);a.equal(c.crystalShatter,1);
 s.world.set(24,24,M.WOOD);s.explosions.triggerExplosion(24,24,4,1);a.equal(c.woodBreak,1);
 s.resize(48,48);a.equal(s.materialAudio,c);a.equal(c.woodBreak,1);
});
test('dash spends stamina once, moves through the regular collision solver and respects walls',()=>{
 const s=new SimulationEngine(64,64),p=new Player(),idle={left:false,right:false,thrust:false};
 for(let y=0;y<64;y++)s.world.set(35,y,M.STONE);
 p.reset(18,20);a.ok(p.triggerDash());a.equal(p.stamina,84);a.equal(p.triggerDash(),false);
 for(let i=0;i<6;i++)p.step(s,idle);
 a.ok(p.x>28&&p.x+6<=35.00001);
 p.reset(18,20);p.stamina=10;a.equal(p.triggerDash(),false);
});
