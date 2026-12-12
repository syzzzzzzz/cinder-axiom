// This fixture drives the production preset and fixed-step simulation; all pressures are game units.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { seedAtmosphereShowcase, pulseAtmosphereShowcase } = require('../.test-build/ui/AtmosphereShowcase');
const M = require('../.test-build/core/materials');
function probe(sim, x, y) {
  return { x, y, oxygen: sim.atmosphere.oxygenAt(x, y), fuel: sim.atmosphere.fuelAt(x, y) };
}
function run(kind) {
  const sim = new SimulationEngine(),
    w = sim.world,
    gas = sim.atmosphere;
  seedAtmosphereShowcase(w);
  if (kind === 'steamOpen' || kind === 'steamThick') {
    for (let x = 356; x < 392; x++)
      for (let y = 104; y < 112; y++) w.set(x, y, kind === 'steamOpen' ? M.AIR : M.STONE);
  }
  if (kind === 'disabled') gas.enabled = false;
  sim.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  let firstLidBreakTick = null,
    sealedAt48,
    jetFlames = 0,
    maxOutletSpeed = 0;
  let steamAboveLidPeak = 0,
    firstSteamAboveLid = null;
  for (let t = 1; t <= 68; t++) {
    if (kind === 'coldVented' && t > 48) {
      // Clamp the left fixture cold during replay; identical geometry and preloaded gas.
      for (let y = 90; y < 165; y++)
        for (let x = 64; x < 161; x++) {
          const i = y * w.width + x;
          w.temp[i] = 20;
          w.tempFraction[i] = 0;
          w.phaseHeat[i] = 0;
        }
    }
    sim.step();
    let escaped = 0;
    for (let y = 80; y < 108; y++)
      for (let x = 310; x < 443; x++) if (w.mat[y * w.width + x] === M.STEAM) escaped++;
    steamAboveLidPeak = Math.max(steamAboveLidPeak, escaped);
    if (escaped && firstSteamAboveLid === null) firstSteamAboveLid = t;
    if (gas.steam.breaks && firstLidBreakTick === null) firstLidBreakTick = t;
    if (t === 48) {
      sealedAt48 = { left: probe(sim, 134, 130), right: probe(sim, 266, 130), flashes: gas.backdrafts };
      if (kind === 'vented' || kind === 'coldVented' || kind === 'disabled') pulseAtmosphereShowcase(sim);
    }
    if (t > 48) {
      let flames = 0;
      for (let y = 116; y < 134; y++)
        for (let x = 136; x < 149; x++) if (w.mat[y * w.width + x] === M.FIRE) flames++;
      jetFlames = Math.max(jetFlames, flames);
      maxOutletSpeed = Math.max(
        maxOutletSpeed,
        Math.hypot(sim.airflow.velocityX(138, 126), sim.airflow.velocityY(138, 126)),
      );
    }
  }
  return {
    kind,
    sealedAt48,
    backdrafts: gas.backdrafts,
    lastBackdraft: gas.lastBackdraft,
    jetFlames,
    maxOutletSpeed,
    finalLeft: probe(sim, 134, 130),
    finalControl: probe(sim, 266, 130),
    steamBreaks: gas.steam.breaks,
    firstLidBreakTick,
    steamAboveLidPeak,
    firstSteamAboveLid,
    pressurePeak: gas.steam.peak,
    weakFace: gas.steam.lastBreak,
  };
}
const trials = ['vented', 'sealed', 'coldVented', 'disabled', 'steamOpen', 'steamThick'].map(run);
assert.ok(trials[0].backdrafts > 0 && trials[0].jetFlames > 0 && trials[0].steamBreaks === 1);
assert.ok(trials.slice(1).every((r) => r.backdrafts === 0));
assert.ok(trials[0].steamAboveLidPeak > 0 && trials[0].firstSteamAboveLid > trials[0].firstLidBreakTick);
assert.equal(trials[4].steamBreaks, 0);
assert.equal(trials[5].steamBreaks, 0);
const json = JSON.stringify(
  { fixture: 'ATMOSPHERE_CHAMBERS', fixedTicks: 68, ventAfter: 48, units: 'simulation', trials },
  null,
  2,
);
if (process.argv[2]) fs.writeFileSync(process.argv[2], json + '\n');
else console.log(json);
