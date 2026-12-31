const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Wands}=require('../.test-build/gameplay/Wands');
const {Enemies}=require('../.test-build/gameplay/Enemies');
const {Player}=require('../.test-build/gameplay/Player');
const {bindBattleActor,bindBattleCue}=require('../.test-build/gameplay/BattleMarks');
const {contactGate}=require('../.test-build/audio/SfxMaterials');
const M=require('../.test-build/core/materials');

// Real Wands swept contact and a stone support. No synthetic hit notifications or damage.
function scene(kind='MIST_DAMPENER',fromRight=false,wall=false) {
  const sim=new SimulationEngine(160,84),w=sim.world, wands=new Wands();
  for(let y=59;y<84;y++)for(let x=0;x<160;x++)w.set(x,y,M.STONE);
  const mobs=new Enemies();mobs.reset([{kind,x:80,y:45}],'contact');
  const e=mobs.audioTargets[0],player=new Player();player.reset(fromRight?104:54,46);
  const x=player.x+3,y=49;
  if(wall)for(let y=0;y<59;y++)w.set(fromRight?100:70,y,M.STONE);
  e.lastSide=fromRight?1:-1;wands.startRigKit();wands.rogue=true;
  const cues=[];bindBattleActor(sim,e);bindBattleCue(sim,(kind,x,y)=>cues.push({kind,x,y}));
  let tick=0;
  const step=(fire=false,ai=false)=>{wands.step(sim,x,y,e.x+e.width/2,ai?e.y+e.height/2:y,fire,mobs.targets);sim.step();
    if(ai)mobs.step(sim,player);tick++;};
  const cast=()=>{step(true);for(let n=0;n<12;n++)step();};
  return {sim,wands,mobs,player,e,cues,cast,step,get tick(){return tick;}};
}

test('real swept projectile gives damage, reaction, directional impulse, and one confirmed audio cue',()=>{
  const a=scene(), b=scene('MIST_DAMPENER',true);
  for(const [q,sign] of [[a,1],[b,-1]]){
    const hp=q.e.hp;q.cast();
    assert.ok(q.e.hp<hp);assert.equal(q.cues.length,1);
    assert.equal(q.cues[0].kind,'strike');assert.ok(q.e.vx*sign>.2);
    assert.ok(q.e.stains.stunTicks>=4&&q.e.stains.stunTicks<=6);
    const x=q.e.x;q.step(false,true);assert.ok((q.e.x-x)*sign>.05,'AI must not overwrite contact impulse');
  }
});

test('cover and immune front armor: no fake damage or knockback; guard sound distinct from miss',()=>{
  const covered=scene('MIST_DAMPENER',false,true);covered.cast();
  assert.equal(covered.e.hp,covered.e.maxHp);assert.deepEqual(covered.cues,[]);
  const guard=scene('rock_shell_carrier');guard.cast();
  assert.equal(guard.e.hp,guard.e.maxHp);assert.equal(guard.e.vx,0);
  assert.equal(guard.e.stains.stunTicks,0);assert.equal(guard.e.flash,0);
  assert.deepEqual(guard.cues.map(q=>q.kind),['guard']);
});

test('burst contacts cannot renew stun during recovery; heavy enemies resist and returns remain deterministic',()=>{
  const q=scene();q.cast();const {e}=q,ready=e.impactReady,hp=e.hp;
  e.tick=ready-4;e.stains.stunTicks=0; q.cast();
  assert.ok(e.hp<hp);assert.equal(e.stains.stunTicks,0);assert.equal(e.impactReady,ready);
  const big=scene('MASON_GOLEM');big.cast();assert.equal(big.e.stains.stunTicks,0);
  assert.ok(big.e.vx>0&&big.e.vx<=.24);
  assert.ok(contactGate('strike').limit<=2&&contactGate('guard').gap>=.15);
});

test('true kill still pays exact physical orb callback and coins once; continuous misses do not grant reward',()=>{
  const q=scene();let killed=0,drops=0;q.mobs.onKill=()=>killed++;q.mobs.onDropGear=()=>drops++;
  for(let n=0;n<180&&!q.e.dead;n++)q.step(true,true);
  assert.ok(q.e.dead);const gold=q.mobs.gold,coins=q.mobs.coinCount;
  assert.equal(killed,1);assert.equal(drops,1);assert.ok(gold+coins>0);
  for(let n=0;n<60;n++)q.step(true,true);
  assert.equal(killed,1);assert.equal(drops,1);
});

test('low motion keeps contact silhouettes while idling emits nothing; boss drama is not replaced',()=>{
  const {HitConfirmation}=require('../.test-build/gameplay/HitConfirmation');
  const {preferReducedMotion}=require('../.test-build/ui/MotionPreference');
  const {SensoryDirector}=require('../.test-build/game/SensoryDirector');
  const d=new SensoryDirector(), strokes=[];
  const c={save(){},restore(){},beginPath(){},fillRect(){},moveTo(){},lineTo(){},stroke(){
    strokes.push(this.strokeStyle);}};
  const f=new HitConfirmation(); f.draw(c,0); assert.deepEqual(strokes,[]);
  try{
    preferReducedMotion(true);f.add(1,12,12,1,0,5,false);f.add(1,32,12,-1,0,0,false);
    f.draw(c,2);assert.deepEqual(strokes,['#ffe6b5','#99cbdf']);
    f.draw(c,30);assert.equal(strokes.length,2);
    d.emit(12,'boss',2,2,1); d.emit(12,'strike',12,12); d.emit(12,'guard',32,12);
    assert.equal(d.image.x,2); assert.equal(d.image.strength,1);
    const cues=[];d.drain((kind,voice)=>cues.push([kind,voice]));
    assert.deepEqual(cues,[['boss','chain'],['strike','strike'],['guard','guard']]);
  }finally{preferReducedMotion(false);}
});
