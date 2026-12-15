const test=require('node:test'), assert=require('node:assert/strict');
const { emptyKills, readCareer, rankings, settleCareer }=require('../.test-build/gameplay/meta/CareerStatsStore');
const { BASE_RIG }=require('../.test-build/gameplay/ModularWeapons');
test('D3: idempotent terminal tally, categories, ranking by wins per attempt instead of raw wins', ()=>{
  const rows=new Map(), old=global.localStorage;
  global.localStorage={ getItem:k=>rows.get(k), setItem:(k,v)=>rows.set(k,v) };
  try {
    const kills={...emptyKills(),arc:2,direct:1,crush:3};
    const settle=(id,finish,rig=BASE_RIG,ticks=500)=>settleCareer(id,finish==='B'?8:4,ticks,finish,rig,kills,5,6);
    assert.ok(settle('1','A')); assert.ok(!settle('1','A'));
    assert.ok(settle('2','death'));
    assert.ok(settle('3','C',BASE_RIG,300));
    assert.ok(settle('4','B',{...BASE_RIG,CHASSIS:'rail',PAYLOAD:'brine'}));
    const r=readCareer();
    assert.deepEqual([r.runs,r.A,r.B,r.C,r.best,r.deepest,r.total,r.physical],[4,1,1,1,300,8,24,20]);
    assert.deepEqual(r.kills,{...emptyKills(),arc:8,direct:4,crush:12});
    assert.equal(rankings(r.chassis).favorite.id,'jet'); assert.equal(rankings(r.chassis).best.id,'rail');
    assert.equal(rankings(r.loads).favorite.id,'empty'); assert.equal(rankings(r.loads).best.id,'brine');
  } finally { global.localStorage=old; }
});
