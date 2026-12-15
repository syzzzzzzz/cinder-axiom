const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {dungeon,resume}=require('./expedition.cjs');
const {stories,selectChains}=require('../.test-build/gameplay/events/MultiActChains');
const {stepChains,hitChain,useChain}=require('../.test-build/gameplay/events/MultiActChainRuntime');
const {holyMarket}=require('../.test-build/gameplay/HolyMarket');

test('deterministic one or two story runs',()=>{
  const sizes=new Set();
  for(let i=0;i<40;i++){
    const a=selectChains('TEST'+i);
    assert.deepEqual(a,selectChains('TEST'+i));sizes.add(a.length);
    assert.equal(new Set(a.map(c=>c.id)).size,a.length);
  }
  assert.deepEqual(sizes,new Set([1,2]));
});

for(const good of [true,false]) for(const [i,id] of stories.entries()) {
  test(id+(good?' · assist':' · plunder')+' across PHS3',async()=>{
    const seed=Array.from({length:100},(_,n)=>'TALE-'+n).find(k=>selectChains(k)[0].id===id);
    let d=dungeon(seed),e=d.run.expedition;
    assert.equal(e.chains.length,e.storySites.length);
    const site=()=>{
      const q=e.storySites.find(v=>v.id===id);
      assert.ok(q,'D'+d.run.floor+' missing '+id);
      d.wizard.player.reset(q.x+1,q.y-13);return q;
    };
    const restore=async()=>{
      // Graph keys are sorted by PHS3. Compare the same canonical bytes in both directions.
      const bytes=o=>Buffer.from(JSON.stringify(o,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v));
      const raw=bytes(e);
      d=await resume(d);e=d.run.expedition;
      assert.deepEqual(bytes(e),raw);
    };
    let q=site(),w=d.sim.world;
    for(let j=-5;j<=5;j++)for(let k=2;k<=7;k++)w.set(q.x+j,q.y-k,M.AIR,true);
    if(!i)hitChain(d,q.x,q.y,{FIELD_MOD:'electrode'},0,12);
    if(i===1){if(good)w.set(q.x,q.y-4,M.WATER,true);else useChain(d,q);}
    if(i===2){
      if(good)for(let k=-4;k<=4;k++)w.set(q.x+k,q.y-2,M.BRINE,true);
      else hitChain(d,q.x,q.y,{},0,12);
    }
    stepChains(d);
    assert.equal(e.chains[0].act,2);
    await restore();
    d.jump(3);q=site();
    assert.equal(e.chains[0].act,2);
    if(!good&&!i)d.wizard.player.x=q.x-9;
    function defeat(){
      const foe=d.enemies.targets.find(m=>m.vendetta);
      assert.ok(foe);foe.hp=0;stepChains(d);
    }
    useChain(d,q);
    if(!good&&!i){assert.equal(e.chains[0].reward,'flux');assert.equal(e.chains[0].act,4);return;}
    if(i===1 && !good) defeat();
    if(i===1 && good) assert.equal(holyMarket(d).goods[1].price,8);
    assert.equal(e.chains[0].act,3);
    await restore();d.jump(i?6:5);q=site();useChain(d,q);
    if(i===1&&!good)defeat();
    if(i===2&&!good){d.wizard.player.x=q.x+q.direction*24;stepChains(d);}
    assert.equal(e.chains[0].act,4);
    assert.equal(e.chains[0].reward,(good?['superrail','stable','zero']:['flux','cursed','salvage'])[i]);
  });
}
