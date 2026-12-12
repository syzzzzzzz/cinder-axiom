'use strict';

const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { queueSimulationCommand, stepSimulation } = require('../.test-build/game/SimulationCommands');
const { AIR, STONE, WATER, WOOD, SAND, FIRE, OIL, ICE } = require('../.test-build/core/materials');

const specs = {
  warning: { at: 2, end: 200, width: 120, height: 104 },
  frontier: { at: 3, end: 95, width: 180, height: 160 },
  releasing: { at: 20, end: 95, width: 180, height: 160 },
  general: { at: 500, end: 1000, width: 96, height: 64 },
};

function fill(sim, x, y, width, height, material) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) {
    sim.world.set(i, j, material);
    sim.dirty.paint(i, j);
  }
}

// A streaming digest carries only 32 bytes of history across a save. No past commands are retained.
function event(state, kind, ...payload) {
  const { sim, runtime: r } = state;
  const record = JSON.stringify([sim.ticks, r.seq++, kind, ...payload]);
  r.stream = createHash('sha256').update(Buffer.from(r.stream, 'hex')).update(record).digest('hex');
}

function bind(state) {
  const { sim, structures, runtime: r } = state;
  structures.onSound = (kind, x, y, strength) => {
    r.cues.push([sim.ticks, kind]);
    event(state, kind, x, y, strength);
  };
  return state;
}

function initialise(name, sentinel) {
  const { width, height } = specs[name];
  const sim = new SimulationEngine(width, height);
  const structures = new GameStructures(sim);
  const runtime = {
    fixture: name, seq: 0, stream: '00'.repeat(32), inputSequence: 0, pendingCommands: [], cues: [],
    extraction: null, settled: null, spalls: 0, material: [0, 0, 0, 0],
  };
  const state = bind({ sim, structures, runtime });
  sim.chemistry.resetSeed(0x43494e44);
  sim.explosions.setSeed(0x45524158);
  if (name === 'warning') {
    // Identical geometry to the delivered chamber, without importing its journal/replay implementation.
    fill(sim, 0, 91, 120, 13, STONE);
    fill(sim, 64, 21, 7, 70, STONE);
    fill(sim, 32, 18, 36, 6, STONE);
    fill(sim, 34, 24, 4, 16, STONE);
    fill(sim, 30, 40, 13, 5, STONE);
    fill(sim, 11, 58, 4, 33, STONE);
    fill(sim, 58, 58, 6, 33, STONE);
    fill(sim, 15, 63, 43, 28, WATER);
    structures.bind(true);
    fill(sim, 34, 28, 4, 5, AIR);
  } else if (name === 'frontier' || name === 'releasing') {
    // The small cap spalls once before a second, larger BFS exhausts its 8192-cell work budget.
    fill(sim, 5, 10, 8, 6, STONE);
    fill(sim, 7, 16, 1, 144, WOOD);
    fill(sim, 36, 20, 120, 80, STONE);
    fill(sim, 96, 100, 1, 60, WOOD);
    structures.bind(true);
    fill(sim, 7, 16, 1, 35, AIR);
    fill(sim, 96, 100, 1, 36, AIR);
  } else {
    fill(sim, 0, 61, 96, 3, STONE);
    fill(sim, 2, 46, 5, 15, STONE);
    fill(sim, 7, 53, 28, 8, WATER);
    fill(sim, 7, 50, 28, 3, OIL);
    fill(sim, 45, 48, 18, 13, ICE);
    sim.setFieldCadence(2);
    structures.bind(true);
    // The queue crosses tick 500. Execute commands once, in sequence, and delete them as we go.
    const kinds = [SAND, WATER, FIRE, OIL, ICE];
    for (let tick = 0, index = 0; tick < 1000; tick += 9, index++) {
      const x = 10 + (index * 29) % 72, material = kinds[index % kinds.length];
      queueSimulationCommand(sim, runtime, { tick, x, y: 7, width: 1, height: 1, material });
      queueSimulationCommand(sim, runtime, { tick, x: x - 1, y: 8, width: 3, height: 1, material });
      queueSimulationCommand(sim, runtime, { tick, x, y: 9, width: 1, height: 1, material });
    }
  }
  // Deliberately not a function of the scene seed or the journal. Only the saved world knows this value.
  sim.world.bgColorRGBA[3] = sentinel;
  return state;
}

function brace(state) {
  queueSimulationCommand(state.sim, state.runtime, {
    tick: state.sim.ticks, x: 34, y: 28, width: 4, height: 5, material: STONE,
  });
}

const chemistry = ['burningCount', 'explosionCount', 'vaporizeCount', 'acidDissolveCount',
  'sparkCount', 'condenseCount', 'explosionRadius'];
const materials = ['iceMelt', 'iceShatter', 'crystalShatter', 'woodBreak'];

function advance(state, end) {
  const { sim, structures, runtime: r } = state;
  while (sim.ticks < end) {
    const first = r.pendingCommands[0];
    if (first && first.tick === sim.ticks && r.fixture === 'general') sim.airflow.impulse(first.x, 15, 3, 0.55);
    const before = structures.bodies.extracted, settled = structures.bodies.settled;
    stepSimulation(sim, structures, r);
    const queue = sim.world.observations;
    if (queue) {
      queue.forEach((ring, i) => {
        event(state, 'kernel', ring.ticks[i], ring.sequences[i], ring.kinds[i], ring.x[i], ring.y[i],
          ring.cause[i], ring.objectId[i], ring.a[i], ring.b[i], ring.c[i]);
      });
      if (queue.overflow) event(state, 'overflow', queue.overflow, ...queue.lostByKind);
    }
    if (structures.bodies.extracted !== before) {
      r.extraction ??= sim.ticks;
      event(state, 'extract', structures.bodies.extracted);
    }
    if (structures.bodies.settled !== settled) {
      r.settled ??= sim.ticks;
      event(state, 'settle', structures.bodies.settled);
    }
    if (structures.support.debrisCount !== r.spalls) {
      r.spalls = structures.support.debrisCount;
      event(state, 'spall', r.spalls);
    }
    const frame = chemistry.map(k => sim.frameEvents[k]);
    if (frame.some(x => x !== 0)) event(state, 'chemistry', ...frame);
    for (let i = 0; i < materials.length; i++) {
      const key = materials[i], count = sim.materialAudio[key];
      if (count === r.material[i]) continue;
      r.material[i] = count;
      const { x, y } = sim.materialPoints[key];
      event(state, key, count, x, y);
    }
  }
}

function witness(state) {
  const { sim, structures, runtime: r } = state;
  const { scan, jobSlot, visitedLastStep } = structures.support;
  return {
    tick: sim.ticks, sentinel: sim.world.bgColorRGBA[3], pendingCommands: r.pendingCommands.length,
    warnings: structures.support.warningCount, spalls: structures.support.debrisCount,
    activeParticles: sim.particles.count, bodies: structures.bodies.count, visitedLastStep,
    activeSearch: scan.active ? { head: scan.head, tail: scan.tail, jobSlot } : null,
    seq: r.seq, stream: r.stream, cues: r.cues.map(cue => cue.slice()),
    extraction: r.extraction, settled: r.settled,
    water: sim.world.mat.reduce((n, m) => n + Number(m === WATER), 0),
  };
}

module.exports = { advance, bind, brace, initialise, specs, witness };
