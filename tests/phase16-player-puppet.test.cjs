const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {playerPuppet,resetPuppet}=require('../.test-build/gameplay/PlayerPuppet');
const {drawPlayer}=require('../.test-build/gameplay/PlayerVisual');
const M=require('../.test-build/core/materials');
function stage(wind=0,wall=-1){
  const s=new SimulationEngine(128,80),g=new WizardLab(),p=g.player;
  p.reset(48,40);g.aimX=100;g.aimY=45;
  for(let x=0;x<128;x++)s.world.set(x,52,M.STONE);
  if(wall>=0)for(let y=0;y<52;y++)s.world.set(wall,y,M.GLASS);
  s.airflow.vx.fill(wind);
  const step=(n=1)=>{for(let i=0;i<n;i++)g.step(s,[]);};
  step(18);
  return {s,g,p,step,a:playerPuppet(p)};
}
function draw(p){
  const pixels=[];
  const c={globalAlpha:1,fillRect(x,y,w,h){pixels.push([this.fillStyle,x,y,w,h]);}};
  drawPlayer(c,p,42);
  assert.equal(c.globalAlpha,1);
  return pixels;
}
test('16.1 motion-driven walk phase, jump/landing elastic pose and fixed player hit box',()=>{
  const {p,g,a,step}=stage();
  assert.equal(a.gait,0);g.input.right=true;step(4);
  assert.ok(a.gait>0&&a.stride>0);
  g.input.right=false;g.input.thrust=true;step(3);
  assert.ok(a.stretch>1&&a.stretch<=1.2);
  const airPhase=a.gait;
  step(3);assert.equal(a.gait,airPhase);g.input.thrust=false;
  for(let i=0;i<60&&!p.grounded;i++)step();
  assert.ok(p.grounded&&a.stretch<1&&a.stretch>=.78);
  assert.deepEqual([p.width,p.height],[6,12]);
  const blocked=stage(0,54);
  blocked.g.input.right=true;blocked.step(10);
  assert.equal(blocked.a.gait,0);
});
test('16.1 quarter-grid wind drives a constrained 7-node cape; 1px wall clips mantle, teleport clears ink',()=>{
  const l=stage(-2),r=stage(2),wall=stage(-2,46);
  assert.ok(l.a.x[6]+10<r.a.x[6]);
  assert.ok(wall.a.x.every(x=>x>=47));
  for(const p of [l,r,wall])for(let i=1;i<7;i++){
    assert.ok(Math.hypot(p.a.x[i]-p.a.x[i-1],p.a.y[i]-p.a.y[i-1])<1.421);
  }
  wall.p.triggerRoll();wall.step();assert.ok(wall.a.ink.life.some(Boolean));
  wall.p.reset(100,40);wall.step();
  assert.ok(!wall.a.ink.life.some(Boolean));
  assert.ok(wall.a.x.every(x=>x>90));
});
test('16.1 roll, kick, actual cast and projectile streaks expire; dry fire never generates recoil',()=>{
  const q=stage();assert.ok(q.p.triggerRoll());q.step();
  assert.ok(q.a.ink.kind.includes(1)&&draw(q.p).length);
  const {s,p,g,a,step}=stage();
  assert.ok(p.triggerKick(s));step(2);
  assert.ok(a.ink.kind.includes(2));step(8);
  g.wands.slots[0].mana=0;g.fireTap=true;step();
  assert.equal(a.recoil,0);
  g.wands.slots[0].mana=100;g.fireTap=true;step();
  assert.equal(a.recoil,1);
  assert.ok(a.angle<0&&a.ink.kind.includes(3)&&a.ink.kind.includes(4));
  g.aimX=6;step(5);assert.ok(a.recoil<.15&&a.facing===-1);
  step(65);assert.equal(a.ink.life.some(Boolean),false);
  assert.equal(a.ink.life.length,96);
});
test('16.1 exactly two damage-flash ticks; repeated draw and puppet recreation never mutate player or world',()=>{
  const {s,p,a,step,g}=stage();
  p.hurt(2,'hit');step();
  assert.equal(a.flash,2);
  const poses=draw(p);
  assert.ok(poses.some(q=>q[0]==='#ffffff'));
  step();assert.equal(a.flash,1);step();assert.equal(a.flash,0);
  const before=JSON.stringify([p,g.wands.exportRuntime()]),mat=s.world.mat.slice();
  const image=draw(p);
  assert.deepEqual(draw(p),image);
  resetPuppet(p);draw(p);
  assert.equal(JSON.stringify([p,g.wands.exportRuntime()]),before);
  assert.deepEqual(s.world.mat,mat);
  assert.ok(!Object.keys(p).includes('puppet'));
});
