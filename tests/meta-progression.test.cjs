const test = require('node:test'), assert = require('node:assert/strict');
const { PARTS, BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { bankParts, readPartsArchive, saveRigRecipe, ARCHIVE_KEY } = require('../.test-build/gameplay/PartsCodex');
const { advanceMeta, readMeta, META_KEY, metaBonuses } = require('../.test-build/gameplay/meta/MetaProgression');
const { rewards } = require('../.test-build/gameplay/meta/MetaMilestones');

test('D1: migrate legacy parts, duplicate entries, recipes and records without modifying the source rows', () => {
  const rows=new Map(), previous=global.localStorage;
  global.localStorage={ getItem:k=>rows.get(k), setItem:(k,v)=>rows.set(k,v) };
  try {
    const legacy = JSON.stringify({known:['brine','brine','missing'],recipes:[{name:'Row 1',rig:BASE_RIG}]});
    rows.set(ARCHIVE_KEY, legacy);
    rows.set('mininoita.records.v1',JSON.stringify({bestAbyssDepth:8,cleanWins:2}));
    const m=advanceMeta();
    assert.equal(m.count,6);
    assert.equal(rows.get(ARCHIVE_KEY),legacy);
    assert.equal(m.depth,8); assert.equal(m.wins,2);
    assert.equal(JSON.parse(rows.get(META_KEY)).schemaVersion,1);
    assert.equal(metaBonuses().daily,true);
    rows.set(ARCHIVE_KEY,JSON.stringify({known:Object.keys(PARTS)}));
    assert.equal(advanceMeta({skin:'axiom_singularity'}).count,23);
    rows.delete(ARCHIVE_KEY);
    assert.equal(readMeta().skin,'axiom_singularity');
    rows.clear();
    for (const bad of ['{"', 'null', '{"schemaVersion":2,"won":true}',
      '{"schemaVersion":1,"collected":[null,"bogus"],"depth":-3,"wins":true,"skin":"arc_trail"}']) {
      rows.set(META_KEY,bad);
      const m=readMeta();
      assert.deepEqual([m.count,m.won,m.depth,m.skin],[5,false,1,'default']);
    }
  } finally { global.localStorage=previous; }
});

test('D1: exact reward thresholds and explicit all-open mode for lab / isolated tests', () => {
  const first={count:5,depth:1,faraday:false,won:false};
  for (const [count,kits,recipes,skins] of [[5,2,2,1],[6,4,4,1],[11,4,4,1],[12,6,4,1],
      [17,6,4,1],[18,6,8,3],[22,6,8,3],[23,6,8,4]]) {
    const r=rewards({...first,count});
    assert.deepEqual([r.kits.length,r.recipes,r.skins.length],[kits,recipes,skins]);
    assert.equal(r.discount,count>=12); assert.equal(r.freeRefresh,count===23);
  }
  for(const depth of [1,2,3,4,7,8,11,12]) {
    const r=rewards({...first,depth});
    assert.equal(r.rail,depth>=8); assert.equal(r.thermite,depth>=12);
    for(const mod of ['flux','galvanic']) assert.equal(r.extra.includes(mod),depth>=2);
    assert.equal(r.extra.includes('twin'),false);
    assert.equal(r.daily,false);
  }
  const r=rewards({...first,depth:4,faraday:true,won:true});
  assert.ok(r.extra.includes('twin')&&r.extra.includes('vent')&&r.heat&&r.daily);
  assert.equal(rewards(first,true).kits.length,6);
});

test('D1: legend equipment and legacy recipes do not distort the 23-entry codex',()=>{
  const rows=new Map(),previous=global.localStorage;
  global.localStorage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
  try {
    assert.ok(bankParts(['superrail','thermite']));
    assert.equal(readMeta().count,5);
    for(const part of Object.keys(PARTS).slice(0,18)) assert.ok(bankParts([part]));
    assert.ok(saveRigRecipe('Old A',BASE_RIG));
    assert.ok(saveRigRecipe('Old B',BASE_RIG));
    assert.ok(saveRigRecipe('Old C',BASE_RIG));
    assert.equal(saveRigRecipe('New',BASE_RIG,2),false);
    assert.equal(readPartsArchive().recipes.length,3);
    assert.ok(saveRigRecipe('Old C',{...BASE_RIG,CHASSIS:'superrail'},2));
    assert.ok(bankParts(Object.keys(PARTS)));
    assert.equal(readMeta().count,23);
    assert.equal(readPartsArchive().recipes[2].rig.CHASSIS,'superrail');
  } finally { global.localStorage=previous; }
});
