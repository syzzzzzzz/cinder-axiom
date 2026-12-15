const test = require('node:test'), assert = require('node:assert/strict');
const { dailyPlan, utcDay } = require('../.test-build/gameplay/DailyRun');
const { enterDaily, dailyBoard, postDaily } = require('../.test-build/gameplay/DailyBoardStorage');
const { BASE_RIG } = require('../.test-build/gameplay/ModularWeapons');
const { standardPool } = require('../.test-build/gameplay/meta/MetaProgression');

test('D2: UTC schedule, fixed kit and mutation, cross-device pool independent of local unlocks', () => {
  const day=utcDay(new Date('2026-12-16T01:23:00+08:00'));
  assert.equal(day,'2026-12-15');
  const plan=dailyPlan(day);
  assert.throws(()=>dailyPlan('2026-02-29'));
  assert.throws(()=>dailyPlan('2026-12-1'));
  assert.notEqual(dailyPlan('2026-12-16').seed,plan.seed);
  const old=global.localStorage, pool=standardPool(true);
  try {
    global.localStorage={getItem(){throw new Error('no local data allowed in daily seeding');}};
    assert.deepEqual(dailyPlan(day),plan); assert.deepEqual(standardPool(true),pool);
  } finally { global.localStorage=old; }
});
test('D2: official slot reserved at entry; retries, replayed save and re-post cannot replace its score', () => {
  const rows=new Map(), old=global.localStorage;
  global.localStorage={ getItem:k=>rows.get(k), setItem:(k,v)=>rows.set(k,v) };
  try {
    const day='2026-12-15', a=enterDaily('one',day), b=enterDaily('two',day);
    assert.equal(a.official,true); assert.equal(b.official,false);
    assert.equal(postDaily(b,9,900,80,'B',BASE_RIG),false);
    assert.equal(postDaily(a,2,600,40,'playing',BASE_RIG),true);
    assert.equal(postDaily(a,4,2100,60,'A',BASE_RIG),true);
    const board=dailyBoard();
    assert.equal(board[0].depth,4); assert.equal(board[0].ending,'A');
    assert.deepEqual(board[0].rig,BASE_RIG); assert.ok(board[0].score>0);
    assert.equal(postDaily(a,12,10000,200,'B',BASE_RIG),false);
    assert.deepEqual(dailyBoard(),board);
    assert.equal(enterDaily('tomorrow','2026-12-16').official,true);
  } finally { global.localStorage=old; }
});

test('D2: campaign checkpoint rejects mutated UTC plans and preserves in-run evidence', ()=>{
  const { newCampaign, validCampaign }=require('../.test-build/gameplay/meta/Campaign');
  const p=dailyPlan('2026-12-15'), c=newCampaign('once',{...p,id:'once',official:true});
  c.badges.crush=14; c.badges.swaps=7; c.kills.arc=2;
  const r=structuredClone(c);
  assert.equal(validCampaign(r,p.seed),true);
  assert.equal(validCampaign({...r,daily:{...r.daily,mutation:'BAD'}},p.seed),false);
  assert.equal(validCampaign({...r,badges:{crush:14,swaps:16}},p.seed),false);
  assert.equal(validCampaign(r,'changed'),false);
});
