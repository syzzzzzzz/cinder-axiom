const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DialogueDirector,IntroMemory,trackIntro,cameraFocus,inIntro}=require('../.test-build/ui/DialogueDirector');
const {bossIntro}=require('../.test-build/lore/BossIntroScripts');
const {CastGuard}=require('../.test-build/input/CastGuard');
const {dungeon,resume}=require('./expedition.cjs');
const scene=bossIntro('pascal_hydro_titan',7,false);

test('advance fills, second click advances, Escape skips, remembered IDs and 200 ms protection',()=>{
  const d=new DialogueDirector(scene,0,true);
  d.tick(580);assert.equal(d.visible,0);
  d.tick(810);assert.ok(d.text && !d.complete);
  d.advance(810);assert.equal(d.text,d.current.text);
  d.advance(811);assert.equal(d.index,1);
  d.skip();assert.ok(d.done);
  const g=new CastGuard();g.protect(840);
  assert.ok(g.blocked(1039));assert.ok(!g.blocked(1040));
  const storage={getItem(){return this.data;},setItem(k,v){this.data=v;}};
  const m=new IntroMemory(storage);m.remember('faraday');
  const next=new IntroMemory(storage);
  assert.ok(next.skip('faraday')&&!next.skip('faraday_superconducting'));
  next.toggle(false);assert.ok(!new IntroMemory(storage).skip('faraday'));
});

test('cinematic clock never steps the physical host, cold continuation matches watched/skipped',async()=>{
  const d=dungeon('INTRO',7),cold=await resume(d);
  const intro=new DialogueDirector(scene,0,true),before=d.boss.snapshot();
  trackIntro(intro,800,675);
  const start=d.sim.ticks;
  intro.tick(750);assert.ok(inIntro());
  assert.equal(cameraFocus('x',0,480,750),560);
  for(let ms=750;ms<6000;ms+=16)intro.tick(ms);
  assert.ok(!inIntro() && intro.done);trackIntro();
  assert.equal(d.sim.ticks,start);assert.deepEqual(d.boss.snapshot(),before);
  for(const game of [cold,d])for(let n=0;n<3;n++){game.sim.step();game.step();}
  assert.deepEqual(cold.boss.snapshot(),d.boss.snapshot());
  assert.ok(Buffer.from(cold.sim.world.mat).equals(Buffer.from(d.sim.world.mat)));
});
