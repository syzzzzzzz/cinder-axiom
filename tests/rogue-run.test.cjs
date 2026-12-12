const test=require('node:test'),a=require('node:assert/strict');
const {RoguelikeRun}=require('../.test-build/gameplay/RoguelikeRun'),{Wands}=require('../.test-build/gameplay/Wands');
const fixture=()=>{const r=new RoguelikeRun();r.start('星河');return {r,p:{hp:36},w:new Wands()}};
test('seeded rests offer three types; reroll is progressively priced and does not replay cards',()=>{
 const {r,p}=fixture(),b=fixture();r.addLoot(40,0,0);r.reachExit(p);b.r.reachExit(b.p);
 a.deepEqual(r.choices,b.r.choices);a.equal(new Set(r.choices.map(c=>c.kind)).size,3);a.equal(b.r.reroll(),false);
 const prev=r.choices.map(c=>c.id);a.equal(r.reroll(),true);a.equal(r.gold,25);a.ok(r.choices.every(c=>!prev.includes(c.id)));a.equal(r.rerollCost,25);a.ok(r.reroll());a.equal(r.gold,0);a.equal(r.rerollCost,35);a.equal(r.reroll(),false);
});
test('four floors persist rewards, guard transition, heal once and finish',()=>{
 const {r,p,w}=fixture();for(let i=0;i<120;i++)r.tick();r.addLoot(7,4,3);
 for(const kind of ['spell','wand','perk']){
  const hp=p.hp;a.ok(r.reachExit(p));a.equal(p.hp,Math.min(100,hp+50));a.equal(r.reachExit(p),false);r.tick();a.equal(r.descend(),false);
  const i=r.choices.findIndex(c=>c.kind===kind),id=r.choices[i].id,old=JSON.stringify(w.slots[0]);
  a.ok(r.choose(i,p,w));a.equal(r.choose(i,p,w),false);a.equal(r.reroll(),false);
  if(kind==='spell'){const mod=id==='WET_CRIT'?id:'NONE',shot=id==='WET_CRIT'?'FIREBALL':id;a.ok(r.equip(w,1,mod,shot));a.equal(w.slots[1].projectile,shot);}
  if(kind==='wand')a.notEqual(JSON.stringify(w.slots[0]),old);if(kind==='perk')a.ok(r.perks[id]);a.ok(r.descend());
 }
 a.ok(r.reachExit(p));a.equal(r.die(),false);a.deepEqual(r.summary(),{isSandboxed:false,seed:'星河',floor:4,state:'victory',activeTicks:120,seconds:2,kills:4,envKills:3,envRatio:.75,gold:7});
});
test('death freezes score; restart clears inventory and stats',()=>{const {r,p,w}=fixture();r.reachExit(p);a.equal(r.equip(w,1,'WET_CRIT','FIREBALL'),false);r.choose(0,p,w);r.descend();r.addLoot(6,1,1);a.ok(r.die());r.tick();r.addLoot(99,8,0);a.equal(r.summary().gold,6);a.equal(r.reachExit(p),false);r.start('新');a.equal(r.summary().envRatio,0);a.deepEqual(r.projectiles,fixture().r.projectiles);a.equal(r.floor,1);});

test('seeded relic replaces only the active slot and preserves installed spells',()=>{const {r,p,w}=fixture();for(let seed=0;seed<100;seed++){r.start(String(seed));r.reachExit(p);const index=r.choices.findIndex(c=>c.id==='relic');if(index<0)continue;w.select(1);const old=w.slots[1];a.ok(r.choose(index,p,w));a.notEqual(old,w.slots[1]);a.equal(w.slots[1].projectile,old.projectile);a.equal(w.slots[1].modifier,old.modifier);a.ok(w.slots[1].manaMax>old.manaMax);const summary=r.summary(w);a.deepEqual(summary.wands,w.slots);a.notEqual(summary.wands[1],w.slots[1]);return;}a.fail('no relic offered')});
