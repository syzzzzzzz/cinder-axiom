const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../.test-build/core/materials');
const {dungeon,resume}=require('./expedition.cjs');
const {habitats,stepHabitat}=require('../.test-build/gameplay/biomes/AbyssNativeBiomes');

test('Three habitats, six physical executions, breach rules and PHS3',async()=>{
  const d=dungeon('NATIVES');
  for(let n=7;n<=9;n++) {
    d.jump(n,undefined,[],undefined,true);
    const h=d.tower.native,w=d.sim.world;
    assert.equal(h.id,habitats[n-7][0]);
    const q=h.zones[0],p=d.wizard.player;
    const kills=[];
    d.enemies.onPhysicalDeath=(kind,origin,source)=>kills.push({kind,source});
    const step=()=>d.enemies.step(d.sim,p);
    const [a,b]=habitats[n-7].slice(3).map(id=>d.enemies.targets.find(e=>e.kind===id));
    const put=(e,m)=>w.set(Math.floor(e.x+e.width/2),Math.floor(e.y+e.height/2),m,true);
    step();assert.ok(!a.dead && !b.dead,h.id);
    if(n===7){
      w.set(q.x-114,q.y-8,M.AIR,true);
      w.temp[q.y*w.width+q.x+58]=260;
    }else if(n===8){
      assert.ok(a.crust);put(a,M.WATER);put(b,M.OIL);
      w.set(q.x+102,q.y-15,M.AIR,true);
    }else{
      put(a,M.WATER);w.set(q.x+52,q.y-60,M.AIR,true);
      w.set(q.x,q.y-1,M.CRYO_GEL,true);
    }
    stepHabitat(d);step();
    if(n===9){assert.ok(a.glazed);a.hurt(1,'踢击');step();}
    assert.ok(q.breached);
    assert.deepEqual(kills.map(k=>k.kind).sort(),[a.kind,b.kind].sort());
    assert.ok(kills.every(k=>k.source.startsWith('环境')));
    const cold=await resume(d);
    assert.deepEqual(cold.tower.native,h);
    assert.equal(cold.enemies.envKills,d.enemies.envKills);
  }
});
