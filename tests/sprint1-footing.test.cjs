const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { Player, pixelAABBBlocked } = require('../.test-build/gameplay/Player');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { FOUNDATION } = require('../.test-build/core/TerrainHardness');

const right = { left: false, right: true, thrust: false };
const left = { left: true, right: false, thrust: false };
function room() {
  const sim = new SimulationEngine(112,80), w = sim.world, p = new Player();
  const fill = (x, y, width, height, m) => {
    for (let j = y; j < y + height; j++)
      for (let i = x; i < x + width; i++) w.set(i,j,m);
  };
  fill(0,60,112,2,M.CERAMIC);
  p.reset(20.25,48);
  return { sim, w, p, fill };
}
const gridMass = (w,m) => w.mat.filter(v => v === m).length;
function activeMass(sim,m) {
  const s = sim.particles;
  return [...s.active.subarray(0,s.count)].filter(id => s.mat[id] === m).length;
}
const occupied = (s,p) => pixelAABBBlocked(s,p.x,p.y,p.width,p.height);
function walk(sim,p,input,frames,particles = false) {
  let peak = 0, minY = p.y;
  for (let n = 0; n < frames; n++) {
    p.step(sim,input);
    assert.equal(occupied(sim,p),false,'unobstructed 6×12 AABB at tick ' + n);
    assert.equal(p.jetting,false);
    minY = Math.min(minY,p.y);
    peak = Math.max(peak,Math.abs(p.vx));
    if (particles) sim.particles.step();
  }
  return { peak,minY };
}

for (const height of [2,4,6]) {
  test('Sprint 1: horizontal-only walking climbs a ' + height + 'px solid step from either side', () => {
    for (const reverse of [false,true]) {
      const { sim,w,p,fill } = room();
      const x = reverse ? 20 : 36;
      fill(x,60-height,24,height,M.STONE);
      if (reverse) p.reset(53.75,48);
      const { peak,minY } = walk(sim,p,reverse ? left : right,22);
      assert.ok(peak > 1 && Math.abs(p.vx) > .25);
      assert.ok(reverse ? p.x < 39 : p.x > 42);
      assert.equal(minY,48-height);
      assert.equal(gridMass(w,M.STONE),24*height);
      assert.equal(gridMass(w,M.CERAMIC),224);
    }
  });
}

for (const [m,height] of [[M.SAND,2],[M.SAND,4],[M.ASH,4],[M.MUD,4],[M.ROCK,4],[M.SAND,6]]) {
  test('Sprint 1: flat horizontal progress and conserved footing, material ' + m + ' depth ' + height, () => {
    const { sim,w,p,fill } = room();
    fill(36,60-height,25,height,m);
    let scattered = false, lifted = false;
    for (let n = 0; n < 28; n++) {
      p.step(sim,right);
      assert.equal(occupied(sim,p),false);
      assert.ok(p.x < 30 || p.vx > 0);
      for (const id of sim.particles.active.subarray(0,sim.particles.count)) {
        if (sim.particles.mat[id] !== m) continue;
        scattered = true;
        if (sim.particles.vx[id] > 0 && sim.particles.vy[id] < 0) lifted = true;
      }
      if (height <= 4) assert.equal(p.y,48,'thin loose layers should push aside, not raise the player');
      sim.particles.step();
    }
    assert.ok(p.x > 48 && p.vx > .25);
    if (height <= 4) assert.ok(scattered && lifted,'loose footing moved as actual particles');
    else assert.equal(scattered,false,'a thick pile uses ordinary step-up, not free excavation');
    assert.equal(gridMass(w,m)+activeMass(sim,m),25*height);
    assert.equal(gridMass(w,M.CERAMIC),224);
  });
}

test('Sprint 1: >6px massive or powder walls, low headroom and an airborne approach cannot boost through', () => {
  for (const [m,height,ceiling] of [[M.STONE,7,false],[M.SAND,7,false],[M.STONE,6,true]]) {
    const { sim,w,p,fill } = room();
    fill(36,60-height,25,height,m);
    if (ceiling) fill(24,46,20,1,M.CERAMIC);
    const { minY } = walk(sim,p,right,24);
    assert.ok(p.x+p.width <= 36+1e-6);
    assert.equal(minY,48);
    assert.equal(gridMass(w,m),25*height);
    assert.equal(sim.particles.count,0);
  }
  const { sim,p,fill } = room();
  fill(36,54,25,6,M.STONE);
  p.reset(30,46);
  p.step(sim,right);
  assert.equal(p.x,30);
  assert.ok(p.y > 46);
  assert.equal(occupied(sim,p),false);
});

test('Sprint 1: a shallow deposit is untouched behind torso obstruction or in a foundation', () => {
  for (const anchored of [false,true]) {
    const { sim,w,p,fill } = room();
    fill(36,56,25,4,M.ROCK);
    if (anchored) {
      for (let j = 56; j < 60; j++)
        for (let i = 36; i < 61; i++) w.flags[j * w.width + i] |= FOUNDATION;
    } else fill(36,43,1,13,M.STONE);
    const { minY } = walk(sim,p,right,25);
    assert.equal(gridMass(w,M.ROCK),100);
    assert.equal(sim.particles.count,0);
    assert.equal(minY,anchored ? 44 : 48);
    assert.ok(anchored ? p.x > 42 : p.x+p.width <= 36+1e-6);
  }
});

test('Sprint 1: kick throws cold signed material parcels; a full pool and wall guard preserve the rest', () => {
  for (const budget of [0,2,20]) {
    const { sim,w,p,fill } = room();
    p.reset(42,48);
    p.facing = -1;
    fill(33,54,6,6,M.MUD);
    fill(32,45,1,15,M.STONE);
    sim.particles.setBudget(budget);
    assert.ok(p.triggerKick(sim));
    assert.equal(sim.particles.count,Math.min(5,budget));
    for (const id of sim.particles.active.subarray(0,sim.particles.count)) {
      assert.equal(sim.particles.mat[id],M.MUD);
      assert.ok(sim.particles.vx[id] < 0 && sim.particles.vy[id] < 0);
    }
    assert.equal(gridMass(w,M.MUD)+activeMass(sim,M.MUD),36);
    assert.equal(gridMass(w,M.STONE),15);
    assert.equal(sim.explosions.count,0);
  }
});
