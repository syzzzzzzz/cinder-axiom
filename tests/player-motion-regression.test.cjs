const test = require('node:test'), assert = require('node:assert/strict');
const root = process.env.MININOITA_TEST_BUILD || '../.test-build';
const M = require(root + '/core/materials');
const { DETACHED } = require(root + '/core/Acid');
const { FOUNDATION } = require(root + '/core/TerrainHardness');
const { SimulationEngine } = require(root + '/core/SimulationEngine');
const { Player, pixelAABBBlocked } = require(root + '/gameplay/Player');
const { WizardLab } = require(root + '/gameplay/WizardLab');
const { playerPuppet } = require(root + '/gameplay/PlayerPuppet');
const { drawPlayer } = require(root + '/gameplay/PlayerVisual');

function room(left = false) {
  const s = new SimulationEngine(112,80), w = s.world, p = new Player();
  const fill = (x,y,width,height,m,flags = 0) => {
    for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
      w.set(i,j,m); w.flags[j*w.width+i] |= flags;
    }
  };
  fill(0,60,112,2,M.CERAMIC);
  p.reset(left ? 65.75 : 20.25,48);
  return {s,w,p,fill};
}
const keys = d => ({left:d < 0,right:d > 0,thrust:false});
function walk(s,p,d,n) {
  let peak = 0, stalls = 0;
  for (let i=0;i<n;i++) {
    p.step(s,keys(d));
    assert.equal(pixelAABBBlocked(s,p.x,p.y,p.width,p.height), false);
    peak = Math.max(peak,Math.abs(p.vx));
    stalls += p.vx === 0 ? 1 : 0;
    s.particles.step();
  }
  return {peak,stalls,x:p.x,y:p.y};
}
function mass(s,m) {
  const q = s.particles;
  return s.world.mat.reduce((a,b)=>a+(b===m),0) +
    [...q.active.subarray(0,q.count)].filter(i=>q.mat[i]===m).length;
}

test('all 1-6px steps remain traversable both ways, while full masonry remains solid',()=>{
  for (const dir of [-1,1]) for(let h=1;h<=7;h++){
    const {s,p,fill}=room(dir<0);
    fill(36,60-h,12,h,M.STONE);
    const moved=walk(s,p,dir,43);
    assert.ok(h<7 ? (dir>0?p.x>48:p.x<30): (dir>0?p.x<=30:p.x>=48),JSON.stringify({dir,h,moved}));
    assert.equal(mass(s,M.STONE),h*12);
  }
});

test('six-pixel stair under a single row of detached blast fragments does not snag either way',()=>{
  for (const dir of [-1,1]) for (const m of [M.STONE,M.GLASS,M.METAL,M.ROCK,M.SAND,M.ASH]){
    const {s,p,fill}=room(dir<0);
    fill(36,54,12,6,M.CERAMIC);
    fill(36,53,12,1,m,DETACHED);
    const moved=walk(s,p,dir,43);
    console.log('DUSTY_STEP',dir,m,JSON.stringify(moved));
    assert.ok(dir>0?p.x>48:p.x<30,'debris should be lifted instead of forming a seventh hard pixel');
    assert.equal(mass(s,m),12);
    assert.equal(mass(s,M.CERAMIC),224+72);
  }
});

test('anchors and ordinary structural walls are not treated as debris',()=>{
  for (const flags of [0,FOUNDATION|DETACHED]){
    const {s,p,fill}=room();
    fill(36,46,12,14,M.STONE,flags);
    const moved=walk(s,p,1,32);
    assert.ok(p.x<=30,JSON.stringify(moved));
    assert.equal(mass(s,M.STONE),168);
    assert.equal(s.particles.count,0);
  }
});

function drawing(p) {
  const pixels = new Map(), ctx = {globalAlpha:1,fillRect(x,y,w,h) {
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pixels.set(i+','+j,this.fillStyle);
  }};
  drawPlayer(ctx,p,42);
  const x=Math.floor(p.x)+3,y=Math.floor(p.y);
  const lens=[];
  for(let j=y-2;j<=y+4;j++)for(let i=x-5;i<=x+4;i++)
    if(pixels.get(i+','+j)==='#95fff1') lens.push(i+.5-x);
  assert.ok(lens.length);
  return lens.reduce((a,b)=>a+b,0)/lens.length;
}
test('movement faces left/right while an independently aimed wand can aim back',()=>{
  const {s}=room(), g=new WizardLab(), p=g.player;
  p.reset(48,48);g.aimY=64;g.aimX=100;
  for(let i=0;i<4;i++)g.step(s,[]);
  g.input.left=true;
  for(let i=0;i<8;i++)g.step(s,[]);
  assert.equal(p.facing,-1);
  const a=playerPuppet(p);
  const leftLens=drawing(p), leftAngle=a.angle;
  console.log('SIDE_LEFT',JSON.stringify({facing:p.facing,puppet:a.facing,lens:leftLens,aimAngle:leftAngle}));
  assert.equal(a.facing,-1);
  assert.ok(leftLens<0 && Math.cos(leftAngle)>0,'left face with wand pointing right');
  g.input.left=false;g.input.right=true;g.aimX=3;
  for(let i=0;i<8;i++)g.step(s,[]);
  const rightLens=drawing(p),rightAngle=a.angle;
  console.log('SIDE_RIGHT',JSON.stringify({facing:p.facing,puppet:a.facing,lens:rightLens,aimAngle:rightAngle}));
  assert.equal(a.facing,1);
  assert.ok(rightLens>0 && Math.cos(rightAngle)<0,'right face with wand pointing left');
});

test('settled blast glass is still loose footing with a saturated particle pool; preserve all parcels',()=>{
  for(const budget of [0,1,128]){
    const {s,p,w,fill}=room();
    fill(36,54,12,6,M.CERAMIC);
    // Use the real pool's deposition path rather than painting the resulting DETACHED bits.
    for(let x=36;x<48;x++){
      w.set(x,52,M.GLASS);
      assert.ok(s.particles.lift(52*w.width+x,0,.5));
    }
    for(let i=0;i<40&&s.particles.count;i++)s.particles.step();
    assert.equal(s.particles.count,0);
    assert.equal(mass(s,M.GLASS),12);
    for(let x=36;x<48;x++){
      const i=53*w.width+x;
      assert.equal(w.mat[i],M.GLASS);
      assert.ok(w.flags[i]&DETACHED);
    }
    s.particles.setBudget(budget);
    const moved=walk(s,p,1,35);
    console.log('SETTLED_FOOTING',budget,JSON.stringify(moved));
    assert.ok(p.x>48);
    assert.equal(mass(s,M.GLASS),12);
  }
});
