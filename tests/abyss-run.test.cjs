const test=require('node:test'),a=require('node:assert/strict');
const {RoguelikeRun}=require('../.test-build/gameplay/RoguelikeRun'),{Wands}=require('../.test-build/gameplay/Wands'),{SimulationEngine}=require('../.test-build/core/SimulationEngine'),M=require('../.test-build/core/materials'),{applyMutators}=require('../.test-build/gameplay/Mutators');
test('forecasts match entry, four distinct biomes and persistent endless rewards',()=>{
 const r=new RoguelikeRun(),w=new Wands(),p={hp:50};r.start('abyss',{large:true,biomeId:'CRYSTAL_HALL'});a.equal(r.biomeId,'CRYSTAL_HALL');
 const seen=[];r.addLoot(121,2,1);
 for(let depth=1;depth<=50;depth++){const expected=r.nextPlan();if(depth<=4)seen.push(r.biomeId);a.equal(r.mutatorIds.length,depth<5?0:depth<10?1:2);a.ok(r.reachExit(p));
 if(depth===4){a.equal(r.state,'choice');a.ok(r.enterAbyss());a.equal(r.gold,121);}
 else{a.equal(new Set(r.choices.map(x=>x.id)).size,3);a.ok(r.choose(depth%3,p,w));a.ok(r.descend());}
 a.equal(r.biomeId,expected.biomeId);a.deepEqual(r.mutatorIds,expected.mutatorIds);}
 a.equal(new Set(seen).size,4);r.jumpToDepth(4);r.reachExit(p);a.ok(r.finishStandard());a.equal(r.state,'victory');
 r.start('abyss',{large:true,direct:true,biomeId:'FROZEN_VAULT',mutatorIds:['PERPETUAL_DARKNESS']});a.equal(r.floor,5);a.equal(r.biomeId,'FROZEN_VAULT');a.deepEqual(r.mutatorIds,['PERPETUAL_DARKNESS']);a.throws(()=>r.jumpToDepth(0));
});
test('mutations generate acid, charge each metal assembly, freeze only exposed water, reset all scalars',()=>{
 const s=new SimulationEngine(50,50),w=s.world,layout={pools:[{x:10,y:20,width:16,height:4,material:M.WATER}],rooms:[],metalNodes:[],dripNodes:[{x:4,y:3}],spawn:{x:0,y:0}};
 for(let x=10;x<26;x++){for(let y=20;y<24;y++)w.set(x,y,M.WATER);w.set(x,24,M.STONE);}w.set(35,30,M.METAL);w.set(39,30,M.METAL);
 const ctrl=applyMutators(s,layout,['ACID_DRIP','SUBZERO_FREEZE','OVERCHARGED_GRID','VOLATILE_PRESSURE'],'check');for(let i=0;i<240;i++)ctrl.step(s);
 a.equal(w.mat[3*50+4],M.ACID);a.ok(w.charge[30*50+35]);a.ok(w.charge[30*50+39]);a.ok(w.mat.includes(M.ICE));a.equal(w.mat[22*50+15],M.WATER);a.equal(s.chemistry.ambientTemperature,-5);a.equal(s.explosions.radiusScale,1.25);a.equal(s.explosions.velocityScale,1.3);
 applyMutators(s,layout,[],1);a.equal(s.chemistry.ambientTemperature,20);a.equal(s.explosions.radiusScale,1);
});
