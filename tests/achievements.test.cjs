const test=require('node:test'), assert=require('node:assert/strict');
const { AchievementTracker }=require('../.test-build/gameplay/achievements/AchievementTracker');
const { SteamAchievementBridge,readBadges }=require('../.test-build/gameplay/achievements/SteamAchievementBridge');
const { ACHIEVEMENTS: ids }=require('../.test-build/gameplay/achievements/AchievementCatalog');
const { badges:zh }=require('../.test-build/i18n/achievements-zh');
const { badges:en }=require('../.test-build/i18n/achievements-en');
test('D4: 36 distinct bilingual IDs, threshold and near-miss events, one Steam callback per earned badge',()=>{
  assert.equal(ids.length,36); assert.equal(new Set(ids).size,36);
  for (const id of ids) {
    assert.match(id,/^ACH_(PHYS|COMB|ART|WALK)_[A-Z0-9_]+$/);
    assert.ok(zh[id]?.length===2 && en[id]?.length===2 && en[id][0]!==zh[id][0]);
  }
  const rows=new Map(), old=global.localStorage, calls=[];
  global.localStorage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
  try {
    const bridge=new SteamAchievementBridge(id=>calls.push(id));
    const a=new AchievementTracker(undefined,bridge);
    const record=(kind,fields={})=>a.record({kind,...fields});
    const repeat=(kind,n)=>{for(let i=0;i<n;i++)record(kind);};
    record('chain',{value:3}); record('clues',{value:23}); record('codex',{value:11});
    record('boss',{depth:3,untouched:false}); record('boss',{depth:4,variant:'crucible_fission_corona'});
    record('clear',{ticks:72001,glass:false,official:false});
    record('victim',{enemy:'arcing_hydra',cause:'电击'});
    for(const [kind,max] of Object.entries({crush:15,quench:10,slide:20,slam:15,program:10,siphon:50,pact:5})) {
      repeat(kind,max-1);
    }
    assert.deepEqual(calls,[]);
    for(const kind of ['crush','quench','slide','slam','program','siphon','pact',
      'hydrogen','guardian','smelt','elite','recipe','legendary'])record(kind);
    for(const [enemy,cause] of [['mag_lev_hammerguard','环境涡流坠毁'],['crucible_solderer','环境急冷'],
      ['arcing_hydra','环境盐水短路'],['cryo_oil_leech','环境冻油燃烧'],['refracting_prism_wraith','环境破镜']])
      record('victim',{enemy,cause});
    record('chain',{value:4}); record('clues',{value:24}); record('codex',{value:23});
    record('boss',{depth:3,untouched:true}); record('boss',{depth:7,variant:'faraday_superconducting'});
    record('boss',{depth:8,variant:'crucible_fission_corona'});
    for(const value of [1,2,4,8])record('slot',{value});
    for(const value of [2,1,4])record('rescue',{value});
    for(const starter of ['jet','rail','prism','mortar','pulse','drill'])record('depth',{depth:2,starter});
    record('depth',{depth:12}); record('clear',{ticks:72000,glass:true,official:true});
    for(const ending of ['A','B','C'])record('ending',{ending});
    record('guardian'); new AchievementTracker(undefined,bridge).record({kind:'elite'});
    assert.deepEqual(calls.sort(),[...ids].sort()); assert.deepEqual(readBadges(),new Set(ids));
  } finally { global.localStorage=old; }
});
