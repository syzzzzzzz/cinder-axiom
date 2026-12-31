const test=require('node:test');
const assert=require('node:assert/strict');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {generateBossCathedral}=require('../.test-build/gameplay/BossCathedral');
const {validateDungeonMap}=require('../.test-build/gameplay/MapValidator');
const {nearestEvent}=require('../.test-build/gameplay/events/RandomEventSolvers');
const fallback=require('../.test-build/gameplay/events/RegionalFallback');
const {regionalCacheLocked}=require('../.test-build/gameplay/events/RegionalSamples');
const {keyLanding,MIN_KEY_BRAKE}=require('../.test-build/gameplay/events/KeyLanding');
const {resume}=require('./expedition.cjs');
const D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Real host and ordinary seeded runs: no biome override, warped topology, free drops or layout stubs.
test('ungroomed seeds: playable optional work even with zero remote districts',async()=>{
  const original=fallback.furnishSparseRoute,rows=[];let capture;
  fallback.furnishSparseRoute=(d,t,...rest)=>{
    const w=d.sim.world,originalMat=Buffer.from(w.mat),regular=t.chests.length;
    const before=d.run.expedition.events.map(q=>q.id),route=t.journeyBranches?.length??0;
    original(d,t,...rest);
    assert.equal(Buffer.compare(originalMat,Buffer.from(w.mat)),0,'a wall fitting rewrote the world');
    assert.equal(t.journeyBranches?.length??0,route,'artificial branch count');
    capture={before,addedOrdinaryChest:t.chests.length-regular,route};
  };
  try{
    for(const seed of ['BH9-00M','LAYOVER-678','RIVET-7F3']){
      const d=new DungeonLab(new SimulationEngine(),new WizardLab(),generateMacroTower,generateBossCathedral);
      d.start(seed,{large:true,starterKit:'oil'});
      const t=d.tower,world=d.sim.world,field=d.run.expedition.events.filter(q=>q.field),poses=[];
      if(seed==='BH9-00M'){
        assert.equal(d.run.biomeId,'FOUNDRY');assert.equal(t.regionalJourneys.length,0);
        assert.equal(capture.before.length,2);assert.ok(field.some(q=>q.field.stop));
        const esc=field.find(q=>q.field.stop==='escape');assert.ok(esc?.id==='vent_kite'&&esc.x>world.width*.5);
        assert.deepEqual(keyLanding(world,{x:248,y:348}),{left:0,right:0});
        assert.ok(field.length>=6);
        assert.ok(t.escapeTrail.path.some(v=>v.x===esc.x&&v.y===esc.y));
        assert.equal(regionalCacheLocked(d,t.escapeTrail.portal),false);
        assert.equal(regionalCacheLocked(d,t.escapeTrail.reward),false);
      }
      assert.ok(field.length>=4,seed+': '+field.map(q=>q.id).join(','));
      assert.equal(new Set(field.map(q=>q.id)).size,field.length);
      assert.ok(validateDungeonMap(world,t,p=>poses.push(...p)).valid);
      const p=d.wizard.player,focus=v=>{p.x=v.x-3;p.y=v.y-12;};
      const visited=field.map(q=>{
        const v=poses.find(v=>Math.hypot(q.x-v.x,q.y-v.y+2)<19&&(focus(v),nearestEvent(d)?.id===q.id));
        assert.ok(v,seed+': E cannot select '+q.id);
        return {id:q.id,stop:q.field.stop??'district',xy:[q.x,q.y],feet:[v.x,v.y]};
      });
      const count=d.run.expedition.events.length,boxes=t.chests.length;
      original(d,t,poses,[...t.chests,...t.enemies,t.exit,t.spawn]);
      assert.equal(d.run.expedition.events.length,count);assert.equal(t.chests.length,boxes);
      const key=field.find(q=>q.id==='gallery_key');let lock=null;
      if(key){
        assert.ok(Math.min(...Object.values(keyLanding(world,key)))>=MIN_KEY_BRAKE);
        const b=key.field.lock,i=t.chests.findIndex(q=>D(q,b)<.1),v=poses.find(v=>(focus(v),d.chestNearby===i));
        assert.ok(i>=0&&i!==d.challenge?.chestIndex&&i!==d.cursed?.chestIndex&&v);
        assert.equal(regionalCacheLocked(d,t.exit),false);assert.equal(regionalCacheLocked(d,t.coreCache),false);
        focus(v);const gold=d.run.gold;d.enter();assert.equal(d.chestOpened(i),false);assert.equal(d.run.gold,gold);
        focus(key.field.approach);d.enter();d.enter();d.enter();assert.equal(key.field.key,'carried');
        focus(v);assert.equal(d.chestNearby,i);d.enter();assert.equal(d.chestOpened(i),true);
        assert.equal(key.field.key,'spent');lock=[b.x,b.y];
      }else assert.ok(t.chests.every(q=>!regionalCacheLocked(d,q)));
      rows.push({seed,biome:t.biomeId,districts:t.regionalJourneys.length,...capture,visited,lock,
        brake:key?keyLanding(world,key):null});
      console.log('SPARSE '+JSON.stringify(rows.at(-1)));
      if(seed==='BH9-00M'){
        const events=d.run.expedition.events,ids=events.map(q=>q.id);
        const restored=await resume(d);
        assert.deepEqual(restored.run.expedition.events.map(q=>q.id),ids);
        assert.equal(regionalCacheLocked(restored,restored.tower.exit),false);
        if(!key)assert.ok(restored.tower.chests.every(q=>!regionalCacheLocked(restored,q)));
        for(const extra of [{cathedral:{}},{native:{}},{arena:{}},{depth:4},{grammar:undefined}]){
          d.run.expedition.events=[];original(d,{...t,...extra},poses,[]);
          assert.equal(d.run.expedition.events.length,0);assert.equal(t.chests.length,boxes);
        }
        // Same actual raster/standing poses, with the loop metadata withheld: no fake route or key.
        d.run.expedition.events=[];
        original(d,{...t,journeyBranches:[],regionalJourneys:[]},poses,[...t.chests,...t.enemies,t.spawn,t.exit]);
        assert.ok(d.run.expedition.events.length>=4);assert.equal(t.chests.length,boxes);
        assert.ok(d.run.expedition.events.every(q=>q.id!=='gallery_key'&&q.field.stop));
        d.run.expedition.events=events;
        if(process.env.SPARSE_MAP){
          const fs=require('node:fs'),file=process.env.SPARSE_MAP;
          fs.writeFileSync(file+'.materials.bin',Buffer.from(world.mat));
          fs.writeFileSync(file+'.json',JSON.stringify({seed,biome:t.biomeId,width:world.width,height:world.height,
            spawn:t.spawn,exit:t.exit,journey:t.journey,branches:t.journeyBranches,regions:t.regionalJourneys,
            oneWay:t.oneWayPlatforms,escape:t.escapeTrail,contracts:[d.cursed?.pos,d.challenge?.pos],
            landmark:t.landmark,riggingStation:t.riggingStation,chests:t.chests,guards:t.enemies,
            preexisting:events.filter(q=>!q.field).map(q=>({id:q.id,x:q.x,y:q.y})),...rows.at(-1)}));
        }
      }
    }
  }finally{fallback.furnishSparseRoute=original;}
  if(process.env.SPARSE_EVIDENCE)require('node:fs').writeFileSync(process.env.SPARSE_EVIDENCE,JSON.stringify(rows));
});
