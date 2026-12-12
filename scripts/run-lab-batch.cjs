'use strict';

const fs = require('node:fs');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const { setElectrochemistry } = require('../.test-build/physics/FaradaicChemistry');
const { setHydrostatic } = require('../.test-build/physics/HydrostaticPressure');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { queueSimulationCommand, stepSimulation } = require('../.test-build/game/SimulationCommands');
const { properties } = require('../.test-build/core/materials');
const { LabProbes } = require('../.test-build/lab/LabProbes');
const { pointFields, lineFields, regionFields } = require('../.test-build/lab/ProbeRing');

const fields = [...new Set([...pointFields, ...lineFields, ...regionFields])].filter(k => k !== 'timestampMs');
const header = ['experiment','seed','probe','x','y','x1','y1', ...fields].join(',') + '\n';
const kinds = [
  ['points', 'point', 'CH', 'placePoint', 4, 2],
  ['sections', 'line', 'L', 'placeLine', 2, 4],
  ['regions', 'region', 'R', 'placeRegion', 2, 4],
];

function check(valid, message) {
  if (!valid) throw new RangeError('lab batch: ' + message);
}
function keys(obj, allowed) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj), 'object required');
  for (const key of Object.keys(obj)) check(allowed.includes(key), 'unknown key: ' + key);
}
function integer(v, min, max, key) {
  check(Number.isSafeInteger(v) && v >= min && v <= max, key);
  return v;
}

function instrument(sim, spec) {
  const probes = new LabProbes(), tracks = [];
  for (const [key, kind, prefix, method, slots, size] of kinds) {
    const list = spec[key] === undefined ? [] : spec[key];
    check(Array.isArray(list) && list.length <= slots, key);
    list.forEach((coords, i) => {
      check(Array.isArray(coords) && coords.length === size && coords.every(Number.isSafeInteger)
        && probes[method](i + 1, ...coords, sim), key + ' coordinate');
      const ring = probes.history(kind, i + 1);
      const prefixRow = [spec.id, spec.seed, prefix + (i + 1), ring.x, ring.y, ring.x1, ring.y1].join(',');
      tracks.push({ ring, prefixRow, indices: fields.map(field => ring.fieldIndex(field)) });
    });
  }
  check(tracks.length, 'no instruments');
  return { probes, tracks };
}

function run(spec, emit) {
  keys(spec, ['id','seed','width','height','ticks','hydrostatic','electromagnetic','faradaic',
    'voltage','commands','points','sections','regions']);
  const width = integer(spec.width, 16, 1600, 'width'), height = integer(spec.height, 16, 960, 'height');
  const ticks = integer(spec.ticks, 1, 100000, 'ticks'), seed = integer(spec.seed, 1, 0xffffffff, 'seed');
  const sim = new SimulationEngine(width, height), structures = new GameStructures(sim), state = {};
  check(spec.hydrostatic === undefined || typeof spec.hydrostatic === 'boolean', 'hydrostatic');
  setHydrostatic(sim.world, spec.hydrostatic === true);
  for (const flag of ['electromagnetic','faradaic']) {
    check(spec[flag] === undefined || typeof spec[flag] === 'boolean', flag);
  }
  if (spec.electromagnetic) {
    const fields = setElectromagnetism(sim.world, true);
    if (spec.faradaic) setElectrochemistry(sim.world, true);
    if (spec.voltage !== undefined) {
      const v = spec.voltage;
      check(Array.isArray(v) && v.length === 3 && Number.isFinite(v[2]) && Math.abs(v[2]) <= 65536, 'voltage');
      fields.electric.setVoltage(integer(v[0],0,width-1,'x'), integer(v[1],0,height-1,'y'), v[2]);
    }
  } else check(!spec.faradaic && spec.voltage === undefined, 'electromagnetic required');
  sim.chemistry.resetSeed(seed);
  sim.explosions.setSeed(seed);
  sim.setActiveWindow(0, 0, width - 1, height - 1);
  structures.bind(true);
  check(Array.isArray(spec.commands) && spec.commands.length <= 4096, 'commands');
  for (const input of spec.commands) {
    keys(input, ['tick','x','y','width','height','material']);
    const material = properties.find(m => m.symbol === input.material);
    check(material && input.tick < ticks, 'material or tick');
    queueSimulationCommand(sim, state, { ...input, material: material.id });
  }
  const { probes, tracks } = instrument(sim, spec);
  for (let i = 0; i < ticks; i++) {
    stepSimulation(sim, structures, state);
    probes.sample(sim, structures.bodies);
    for (const { ring, prefixRow, indices } of tracks) {
      if (ring.previousTick !== sim.ticks) continue; // never re-export an old large-region sample
      let row = prefixRow;
      for (const index of indices) {
        const v = ring.value(ring.count - 1, index);
        row += ',' + (Number.isFinite(v) ? String(v) : '');
      }
      emit(row + '\n');
    }
  }
  probes.clear();
}

function batch(spec, emit) {
  keys(spec, ['version','experiments']);
  check(spec.version === 1 && Array.isArray(spec.experiments) &&
    spec.experiments.length > 0 && spec.experiments.length <= 64, 'version or experiment count');
  const seen = new Set();
  emit(header);
  for (const item of spec.experiments) {
    check(typeof item?.id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(item.id)
      && !seen.has(item.id), 'invalid or duplicate id');
    seen.add(item.id);
    run(item, emit);
  }
}

function main(args) {
  check(args.length === 2, 'node scripts/run-lab-batch.cjs manifest.json NEW_OUTPUT_DIRECTORY');
  const [manifest, dir] = args;
  const spec = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const hash = createHash('sha256');
  fs.mkdirSync(dir); // never overwrite a previous run
  const file = path.join(dir,'series.csv');
  let rows = -1;
  try {
    const fd = fs.openSync(file, 'wx');
    try {
      batch(spec, line => {
        fs.writeFileSync(fd, line);
        hash.update(line);
        rows++;
      });
    } finally {
      fs.closeSync(fd);
    }
    const sha256 = hash.digest('hex');
    fs.writeFileSync(file + '.sha256', sha256 + '  series.csv\n', { flag: 'wx' });
    console.log(JSON.stringify({ experiments: spec.experiments.length, rows, sha256 }));
  } catch (error) {
    for (const partial of [file, file + '.sha256']) fs.rmSync(partial, { force: true });
    fs.rmdirSync(dir);
    throw error;
  }
}
if (require.main === module) main(process.argv.slice(2));
module.exports = { batch };
