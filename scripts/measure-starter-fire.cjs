// Production physics/firing entry points with an isolated, anchored walkway: same geometry/single input for A/B.
const path = require('node:path');
const build = process.env.CINDER_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const { SimulationEngine } = require(path.join(build, 'core/SimulationEngine'));
const { Wands } = require(path.join(build, 'gameplay/Wands'));
const { BASE_RIG } = require(path.join(build, 'gameplay/ModularWeapons'));
const M = require(path.join(build, 'core/materials'));

function sample(kind, { ticks = 180, sustained = false, upgrade = false } = {}) {
  const width = 160, row = 40, height = 64;
  const sim = new SimulationEngine(width, height), g = sim.world, wands = new Wands();
  wands.startRigKit();
  const tank = kind === 'reloadOil' || kind === 'sealedOil';
  if (tank) {
    if (upgrade) wands.setRig(0, { ...BASE_RIG, PAYLOAD:'oil', CHASSIS:'mortar' });
    else wands.hotSwapPayload(0, { ...BASE_RIG, PAYLOAD:'oil' });
  }
  for (let x = 0; x < width; x++) {
    for (let y = row + 1; y < height; y++) g.set(x, y, M.STONE);
    if (kind === 'dry' || tank) continue;
    if (kind === 'firebreak' && x >= 67 && x < 85) continue;
    g.set(x, row, kind === 'oil' ? M.OIL : M.WOOD);
    if (kind === 'wet') g.set(x, row - 1, M.WATER);
  }
  if (kind === 'starved') sim.atmosphere.oxygen.fill(0);
  if (kind === 'sealedOil') {
    for (let x = 1; x < width - 1; x++) g.set(x, 6, M.STONE);
    for (let y = 6; y <= row; y++) { g.set(1,y,M.STONE); g.set(width-2,y,M.STONE); }
  }
  sim.dirty.curr.rect(0,0,width-1,height-1);
  const before = g.mat.slice(), seen = new Set(), checkpoints = [];
  let peakBurn = 0, peakFlame = 0, blasts = 0, lostStone = 0, temp = 0, pressure = 0, nextFirst = null;
  let peakOil = 0;
  for (let t = 1; t <= ticks; t++) {
    wands.step(sim, 40, 22, 55, 40, sustained || t === 1, []);
    sim.step();
    let burning = 0, flames = 0, oil = 0;
    for (let i = 0; i < g.size; i++) {
      if (g.flags[i] & M.BURNING) { burning++; seen.add(i % width); temp = Math.max(temp, g.temp[i]); }
      if (g.mat[i] === M.FIRE) flames++;
      if (g.mat[i] === M.OIL) oil++;
    }
    if (burning && nextFirst === null) nextFirst = t;
    peakBurn = Math.max(peakBurn,burning); peakFlame = Math.max(peakFlame,flames);
    peakOil = Math.max(peakOil,oil);
    blasts += sim.frameEvents.explosionCount;
    pressure = Math.max(pressure,sim.atmosphere.steam.peak);
    if ([15,45,90,ticks].includes(t)) checkpoints.push({ t,burning,flames,oil,columns:seen.size });
  }
  for (let i = 0; i < g.size; i++) if (before[i] === M.STONE && g.mat[i] !== M.STONE) lostStone++;
  return { kind, ticks, casts:wands.casts, peakBurn, peakFlame, peakOil, temp, pressure, blasts,
    burntColumns:seen.size, rightmost:Math.max(-1,...seen), lostStone, nextFirst,
    oilReserve:wands.slots[0].oilReserve, checkpoints };
}

if (require.main === module) {
  for (const kind of ['dry','wood','firebreak','oil','starved','wet','reloadOil','sealedOil'])
    console.log(JSON.stringify(sample(kind)));
}
module.exports = { sample };
