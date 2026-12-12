const test=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {RoguelikeRun}=require('../.test-build/gameplay/RoguelikeRun');
const B=require('../.test-build/gameplay/PocketBottle');
const M=require('../.test-build/core/materials');
function setup(mat){
  const sim=new SimulationEngine(120,80),run=new RoguelikeRun();
  run.start('bottle');
  const player={x:15,y:32,width:6,height:12,dead:false};
  const d={run,sim,wizard:{player,aimX:96,aimY:38}};
  const w=sim.world,bag=B.pocketBottleState(d);
  if(mat)for(let y=35;y<=41;y++)for(let x=24;x<=31;x++)w.set(x,y,mat);
  function count(m){
    let total=0;
    for(const id of w.mat)if(id===m)total++;
    const p=sim.particles;
    for(let i=0;i<p.count;i++)if(p.mat[p.active[i]]===m)total++;
    for(const packet of [...bag.held,...(bag.flight?.payload??[])])if(packet.mat===m)total++;
    return total;
  }
  function wall(x,id=M.STONE){
    for(let y=0;y<w.height;y++)w.set(x,y,id);
  }
  return {w,d,bag,count,wall};
}

test('15.2 five basin materials are carried, metered, and redeposited with their co-moving state',()=>{
  for(const mat of [M.WATER,M.OIL,M.ACID,M.BRINE,M.MERCURY]){
    const {w,d,bag,count,wall}=setup(mat);
    const data={temp:81,tempFraction:.375,charge:23,life:31,burn:54,phaseHeat:7.5,
      acidStrength:119,moisture:15,flowDir:-1,colorRGBA:0xff107b23,lightMetaRGBA:0xff00aa00};
    for(let i=0;i<w.size;i++)if(w.mat[i]===mat)for(const key in data)w[key][i]=data[key];
    assert.equal(count(mat),56);
    assert.ok(B.fillPocketBottle(d));assert.equal(bag.held.length,24);
    assert.equal(B.fillPocketBottle(d),false);
    assert.equal(count(mat),56);
    d.wizard.player.x=56;
    wall(63);assert.equal(B.pourPocketBottle(d),false);
    assert.equal(bag.held.length,24);
    wall(63,M.AIR);
    assert.ok(B.pourPocketBottle(d));assert.equal(bag.held.length,20);
    for(let x=64;x<68;x++){
      const i=38*w.width+x;
      assert.equal(w.mat[i],mat);
      for(const key in data)assert.equal(w[key][i],data[key],key);
    }
    assert.equal(count(mat),56);
  }
});

test('15.2 one pixel barrier blocks fill, throw, pour, pickup and kick without phantom consumption',()=>{
  const {w,d,bag,wall,count}=setup(M.WATER);
  wall(22,M.GLASS);d.run.anvil.bottles.OIL=1;
  assert.equal(B.fillPocketBottle(d),false);
  assert.equal(B.throwPocketBottle(d),false);
  assert.equal(B.pourPocketBottle(d),false);
  assert.equal(d.run.anvil.bottles.OIL,1);
  assert.equal(count(M.WATER),56);
  wall(22,M.AIR);
  assert.ok(B.dropPocketBottle(d));
  assert.equal(d.run.anvil.bottles.OIL,0);
  wall(22,M.CRYSTAL);
  assert.equal(B.pickupPocketBottle(d),false);
  assert.equal(B.kickPocketBottle(d),false);
  assert.equal(count(M.OIL),24);
  wall(22,M.AIR);
  assert.ok(B.pickupPocketBottle(d));
  assert.ok(!bag.flight&&bag.held.length===24);
  assert.equal(B.pickupPocketBottle(d),false);
  assert.equal(w.mat[38*w.width+23],M.AIR);
});

test('15.2 real airborne arc stops on a one-pixel wall and spills only on impact side',()=>{
  const {d,bag,w,count,wall}=setup(M.WATER);
  assert.ok(B.fillPocketBottle(d));
  d.wizard.player.x=36;wall(103);
  assert.ok(B.throwPocketBottle(d));
  assert.equal(B.throwPocketBottle(d),false);
  const start=bag.flight.y;
  for(let tick=0;tick<8;tick++)B.stepPocketBottles(d);
  assert.ok(bag.flight.y<start-3&&bag.flight.vy<0);
  B.stepPocketBottles(d);
  assert.ok(bag.flight.vy>0&&bag.flight.payload.length===24);
  for(let tick=0;tick<10;tick++)B.stepPocketBottles(d);
  assert.equal(bag.flight,null);
  assert.equal(count(M.WATER),56);
  const landed=[];
  for(let i=0;i<w.size;i++)if(w.mat[i]===M.WATER&&i%w.width>50)landed.push(i%w.width);
  assert.equal(landed.length,24);
  assert.ok(landed.every(x=>x>=97&&x<103));
});

test('15.2 a jammed spill retries only the retained packets, even with no particle budget',()=>{
  const {w,d,bag,count}=setup();
  d.sim.particles.setBudget(0);
  d.run.anvil.bottles.ETHER=1;
  assert.ok(B.throwPocketBottle(d));
  assert.equal(count(M.ETHER),24);
  for(let y=31;y<=45;y++)for(let x=16;x<=30;x++)if(y!==38||x!==23)w.set(x,y,M.STONE);
  for(let t=0;t<10;t++)B.stepPocketBottles(d);
  assert.ok(bag.flight.broken);assert.equal(bag.flight.payload.length,23);
  assert.equal(count(M.ETHER),24);
  for(let y=34;y<=42;y++)for(let x=19;x<=22;x++)w.set(x,y,M.AIR);
  B.stepPocketBottles(d);
  assert.equal(bag.flight,null);
  assert.equal(count(M.ETHER),24);
});

test('15.2 kick launches a dropped bottle, denser equal-volume payload receives less speed',()=>{
  function speed(mat){
    const {d,bag,count}=setup(mat);
    assert.ok(B.fillPocketBottle(d));
    d.wizard.player.x=38;
    assert.ok(B.dropPocketBottle(d));assert.ok(B.kickPocketBottle(d));
    const vx=bag.flight.vx;
    assert.ok(vx>0);assert.equal(count(mat),56);
    return vx;
  }
  assert.ok(speed(M.WATER)>speed(M.MERCURY));
});
