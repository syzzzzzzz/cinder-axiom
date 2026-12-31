const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {generateBossCathedral}=require('../.test-build/gameplay/BossCathedral');
const {validateDungeonMap}=require('../.test-build/gameplay/MapValidator');
const {BIOME_IDS}=require('../.test-build/gameplay/Biomes');
const {useEvent,solveEvent,contactEvent,nearestEvent}=require('../.test-build/gameplay/events/RandomEventSolvers');
const {regionalCacheLocked,claimRegionalCache,regionalCacheHint}=
  require('../.test-build/gameplay/events/RegionalSamples');
const {makeEvent}=require('../.test-build/gameplay/events/RandomEventRegistry');
const {installRegionalFieldwork}=require('../.test-build/gameplay/events/RegionalFieldwork');
const {resume}=require('./expedition.cjs');
const {keyLanding,MIN_KEY_BRAKE,bestKeyLanding}=require('../.test-build/gameplay/events/KeyLanding');
const M=require('../.test-build/core/materials');
const seed='AUDIT-PLAIN',dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const create=()=>new DungeonLab(new SimulationEngine(),new WizardLab(),generateMacroTower,generateBossCathedral);
const focus=(d,q)=>{d.wizard.player.x=q.x-3;d.wizard.player.y=q.y-12;};
const rack=d=>d.run.expedition.events.find(q=>q.id==='gallery_key');

test('six production ecologies: local reachable activities, remote non-blocking reward and escape exclusion',()=>{
  const rows=[];
  for(const biome of BIOME_IDS){
    const d=create();d.start(seed,{large:true,biomeId:biome});
    const {events}=d.run.expedition,t=d.tower;
    const field=events.filter(q=>q.field),base=events.filter(q=>!q.field),a=rack(d);
    assert.ok(base.length>=1&&base.length<=2);
    assert.ok(field.length>=3,JSON.stringify({biome,events}));
    let zone=-1;
    if(a){
      assert.ok(a.field.lock&&dist(a,a.field.lock)>180);
      zone=t.regionalJourneys.findIndex(r=>r.reward&&dist(r.reward,a.field.lock)===0);
      assert.ok(zone>=0&&zone!==a.field.area);
      assert.ok(!t.escapeTrail?.reward||dist(a.field.lock,t.escapeTrail.reward)>3);
      const margin=keyLanding(d.sim.world,a);assert.ok(Math.min(margin.left,margin.right)>=MIN_KEY_BRAKE);
    }else assert.ok(t.chests.every(p=>!regionalCacheLocked(d,p)),biome+' absent rack cannot lock loot');
    assert.ok(!regionalCacheLocked(d,t.exit));
    assert.ok(!regionalCacheLocked(d,t.coreCache));
    assert.equal(new Set(events.map(q=>q.id)).size,events.length,biome+' duplicate paid event');
    const before=d.run.gold,p=d.wizard.player,poses=[];
    const report=validateDungeonMap(d.sim.world,t,reachable=>poses.push(...reachable));
    assert.ok(report.valid,JSON.stringify({biome,report}));
    const witnesses=new Map();
    for(const q of field){
      const witness=poses.reduce((b,x)=>dist(x,q.field.approach)<dist(b,q.field.approach)?x:b,poses[0]);
      // Navigation validates an actual 6x12 actor. Stamped side fixtures reserve a true edge approach.
      if(dist(witness,q.field.approach)>20)throw Error(JSON.stringify({biome,q,witness}));
      const access=poses.find(v=>Math.hypot(q.x-v.x,q.y-v.y+2)<=18.9&&dist(v,q.field.approach)<=21);
      assert.ok(access,biome+': rendered station cannot be reached by actual E radius: '+q.id);
      witnesses.set(q.id,access);
      assert.ok(dist(q,t.spawn)>145);
      if(q.field.returnLeg){
        const region=t.regionalJourneys[q.field.area];
        assert.ok(region.returnPath.some(v=>dist(v,q)===0));
        assert.ok(region.path.every(v=>dist(v,q)>32));
        assert.ok(field.some(o=>o!==q&&o.field.area===q.field.area&&dist(o,q)>=75));
      }
      for(let j=0;j<20;j++)solveEvent(d,q);
      assert.equal(q.state,'active',biome+': remote unvisited event paid itself');
      assert.equal(q.progress,0);
    }
    assert.equal(d.run.gold,before);
    const origin={x:p.x,y:p.y},box=a?t.chests.findIndex(v=>dist(v,a.field.lock)===0):-1;
    const lockAccess=a?poses.find(v=>{p.x=v.x-3;p.y=v.y-12;return d.chestNearby===box;}):null;
    if(a)assert.ok(lockAccess,biome+': actual optional lock has no reachable interaction pose');
    for(const q of field){focus(d,witnesses.get(q.id));assert.equal(nearestEvent(d)?.id,q.id);}
    p.x=origin.x;p.y=origin.y;
    rows.push({biome,main:{groups:t.encounters.length,ordinaryExit:t.exit},regions:t.regionalJourneys.length,
      legacyEvents:base.map(q=>q.id),key:a?[a.x,a.y]:null,lock:a?[a.field.lock.x,a.field.lock.y]:null,
      brake:a?keyLanding(d.sim.world,a):null,lockDistrict:t.regionalJourneys[zone]?.district??null,lockAccess,
      sites:field.map(q=>({id:q.id,x:q.x,y:q.y,area:q.field.area,
      access:witnesses.get(q.id),returnLeg:!!q.field.returnLeg,
      type:q.id==='gallery_key'?'key':q.field.assay?'assay':q.field.mounted?'fixture':'wall fitting'})),
      escape:t.escapeTrail?.portal??null,player:{x:p.x,y:p.y}});
  }
  console.log('REGIONAL-CONTENT '+JSON.stringify(rows));
  if(process.env.REGIONAL_EVIDENCE)require('node:fs').writeFileSync(process.env.REGIONAL_EVIDENCE,
    JSON.stringify({seed,method:'production DungeonLab; real material graph, no playtime estimate',rows},null,2));
});

test('one-way/empty floor provides no inaccessible key and cannot charge the ordinary exit',()=>{
  const t={depth:1,grammar:{},biomeId:'MINES',journey:[],regionalJourneys:[],
    escapeTrail:{reward:{x:120,y:80},portal:{x:128,y:72},path:[]}};
  const d=create();d.run.expedition.events=[];
  installRegionalFieldwork(d,t,[],()=>{throw Error('unexpected fixture');},()=>{throw Error('unexpected stamp');});
  assert.equal(d.run.expedition.events.length,0);
  assert.equal(regionalCacheLocked(d,t.escapeTrail.reward),false);
  assert.equal(claimRegionalCache(d,t.escapeTrail.reward),false);
});

test('production chest: cold key phase and one-shot loot; contextual kick needs no rare tool',async()=>{
  let d=create();d.start(seed,{large:true,biomeId:'MINES'});
  let q=rack(d);const chest=q.field.lock,spare=d.tower.coreCache,items=d.gear.items.length;
  assert.equal(regionalCacheLocked(d,chest),true);assert.equal(regionalCacheLocked(d,spare),false);
  assert.ok(regionalCacheHint(d));assert.equal(claimRegionalCache(d,chest),false);
  assert.equal(d.gear.items.length,items);assert.equal(useEvent(d,q),false,'cannot retrieve at range');
  const slot=d.tower.chests.findIndex(v=>dist(v,chest)===0);
  assert.ok(slot>=0);const gold=d.run.gold;
  d.wizard.player.x=chest.x-3;d.wizard.player.y=chest.y-6;
  assert.equal(d.chestNearby,slot);
  d.enter();assert.equal(d.chestOpened(slot),false);assert.equal(d.run.gold,gold);
  assert.equal(d.gear.items.length,items);assert.equal(d.run.expedition.notice,regionalCacheHint(d));
  focus(d,q);assert.equal(nearestEvent(d),q);assert.equal(d.enter(),true);assert.equal(q.progress,1);
  assert.ok(d.enter());assert.equal(q.field.key,'loose');
  assert.equal(regionalCacheLocked(d,chest),true,'released key must actually be taken');
  d=await resume(d);q=rack(d);assert.equal(q.field.key,'loose');
  focus(d,q);assert.ok(d.enter());assert.equal(q.field.key,'carried');
  assert.equal(regionalCacheLocked(d,chest),false);
  const old=d.gear.items.length;
  assert.equal(claimRegionalCache(d,spare),false);
  d.wizard.player.x=chest.x-3;d.wizard.player.y=chest.y-6;
  assert.equal(d.chestNearby,slot);assert.ok(d.enter());assert.equal(d.chestOpened(slot),true);
  assert.ok(d.gear.items.length>old);assert.equal(d.run.gold-gold,8+d.run.floor*2);
  assert.equal(claimRegionalCache(d,chest),false);assert.equal(q.field.key,'spent');
  d=await resume(d);assert.equal(rack(d).field.key,'spent');assert.equal(claimRegionalCache(d,chest),false);
});

test('no idle reward: sample depleted, sequential catalyst, two-sided actuation, finite payout',()=>{
  const d=create(),w=d.sim.world,p=d.wizard.player,x=120,y=110;
  d.run.start('FIELD-SAMPLE');d.run.floor=1;
  const site=id=>{
    for(let i=-16;i<=16;i++)for(let j=0;j<=16;j++)w.set(x+i,y-j,j?M.AIR:M.STONE,true);
    const q=makeEvent(id,x,y,1);q.field={area:1,approach:{x,y},assay:true};
    d.run.expedition.events=[q];focus(d,q);return q;
  };
  let q=site('silt_press');w.set(x,y-5,M.SAND,true);solveEvent(d,q);assert.equal(q.powered,0);
  useEvent(d,q);solveEvent(d,q);assert.equal(q.powered,1);assert.equal(w.mat[(y-5)*w.width+x],M.AIR);
  const before=d.run.gold;useEvent(d,q);assert.equal(d.run.gold-before,8);assert.equal(useEvent(d,q),false);
  q=site('condensate_sampler');useEvent(d,q);w.set(x,y-3,M.WATER,true);solveEvent(d,q);assert.equal(q.progress,0);
  w.set(x+1,y-4,M.STEAM,true);solveEvent(d,q);assert.equal(q.powered,0);assert.equal(q.progress,1);
  solveEvent(d,q);assert.equal(q.powered,1);assert.equal(w.mat[(y-3)*w.width+x],M.AIR);
  q=site('quench_sampler');useEvent(d,q);w.set(x,y-5,M.FIRE,true);solveEvent(d,q);assert.equal(q.powered,0);
  w.set(x,y-5,M.WATER,true);solveEvent(d,q);assert.equal(q.powered,1);
  q=site('cinder_sieve');useEvent(d,q);w.set(x,y-7,M.ASH,true);solveEvent(d,q);assert.equal(q.powered,1);
  q=site('vent_kite');p.x=x-8;useEvent(d,q);useEvent(d,q);solveEvent(d,q);assert.equal(q.progress,1);
  p.x=x+5;for(let i=0;i<3;i++){useEvent(d,q);solveEvent(d,q);}assert.equal(q.powered,1);
  q=site('crystal_resonator');useEvent(d,q);p.x=x-8;useEvent(d,q);solveEvent(d,q);assert.equal(q.progress,1);
  // Let the real kick edge settle rather than accepting held input twice.
  for(let i=0;i<20;i++){p.step(d.sim,{});solveEvent(d,q);}
  p.x=x+2;useEvent(d,q);solveEvent(d,q);assert.equal(q.powered,1);
  q=site('gallery_key');q.field.key='latched';q.field.lock={x:280,y:65};
  contactEvent(d,x,y-4,{FIELD_MOD:'magnet'});assert.equal(q.field.key,'latched');
  useEvent(d,q);contactEvent(d,x,y-4,{FIELD_MOD:'magnet'});assert.equal(q.field.key,'loose');
});

test('braking bay uses continuous structural footing, rejects planks, ice, oil and a hidden head obstruction',()=>{
  const d=create(),w=d.sim.world,center={x:100,y:120};
  for(let x=45;x<=155;x++)for(let y=120;y<124;y++)w.set(x,y,M.STONE,true);
  assert.deepEqual(keyLanding(w,center),{left:36,right:36});
  assert.equal(bestKeyLanding(w,[center],()=>0),center);
  for(const m of [M.WOOD,M.ICE,M.AIR]){
    for(let x=108;x<=139;x++)for(let y=120;y<124;y++)w.set(x,y,m,true);
    assert.equal(bestKeyLanding(w,[center],()=>0),undefined);
  }
  for(let x=108;x<=139;x++)for(let y=120;y<124;y++)w.set(x,y,M.STONE,true);
  w.set(110,119,M.OIL,true);assert.equal(bestKeyLanding(w,[center],()=>0),undefined);
  w.set(110,119,M.AIR,true);w.set(110,109,M.STONE,true);
  assert.equal(bestKeyLanding(w,[center],()=>0),undefined);
});
