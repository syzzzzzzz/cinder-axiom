import { DepthGradient } from '../core/DepthGradient';
import { checkDimensions } from '../core/GridDimensions';
import { MATERIAL_COUNT } from '../core/materials';
import { SimulationEngine } from '../core/SimulationEngine';
import { hydrostaticFor, setHydrostatic } from '../physics/HydrostaticPressure';
import { restoreElectromagnetic, snapshotElectromagnetic } from '../physics/ElectromagneticState';
import { restoreFaradaic, snapshotFaradaic } from '../physics/FaradaicState';
import { CAPACITY } from '../physics/ParticlePool';
import { BODY_CAP, PIXEL_CAP, RigidBody2D } from '../physics/RigidBody2D';
import { packGraph, unpackGraph, type GraphPolicy } from '../sim-core/CheckpointGraph';
import { FIELD_SECTION, packFieldSections, readFieldSections } from '../sim-core/FieldSnapshotDirectory';
import { decodeSnapshot, encodeSnapshot } from '../sim-core/SnapshotCodec';
import { GameStructures } from './GameStructures';
import { validateCommands, type CommandState } from './SimulationCommands';

const DESCRIPTOR = 0x5301, LANES = 0x5302, PROFILE = 0x5303;
const SECTIONS = [DESCRIPTOR, LANES, PROFILE];
// Phase 14 adds persisted coupling switches and breakable rigid links.
const MATERIAL_VERSION = 1, CHECKPOINT_VERSION = 3, LEGACY_MATERIALS = 49;

export type CheckpointRuntime = Record<string, unknown> & CommandState;
export interface RestoredSimulation {
  sim: SimulationEngine;
  structures: GameStructures;
  runtime: CheckpointRuntime;
}

const omitted: Record<string, readonly string[]> = {
  SimulationEngine: ['phaseMs'],
  GridWorld: ['placementWitness', 'tracePacket', 'traceSwap', 'traceConversion', 'traceProcess',
    'onStructureCut', 'materialPopulationChange', 'materialPopulationMask',
    'settleClimate', 'resetClimateAge', 'climateRepaint'],
  GameStructures: ['player', 'onSound'],
  StructureContactIndex: ['enemies'],
  StructuralIntegrity: ['onWarning'],
  RigidBodySystem: ['onCutPoolImpact'],
  ParticlePool: ['onShardContact'],
  PressureStencil: ['factory'],
  AirflowPulse: ['liveBlast'],
  Chemistry: ['liftOil', 'onMaterialChange'],
  Explosions: ['onMaterialChange', 'onImpact'],
};

function policy(height: number, legacy = false): GraphPolicy {
  return {
    ignore: (kind, key) => omitted[kind]?.includes(key) ?? false,
    instantiate: tag => tag === 'RigidBody2D' ? new RigidBody2D() :
      tag === 'DepthGradient' ? new DepthGradient(1, { temperatureC: 0, oxygen: 0 }, height) : undefined,
    variableLane: (owner, key) => owner === 'StructureContactIndex' && key === 'head',
    extendLane: (owner, key, length) =>
      legacy && owner === 'ThermalEngine' && key === 'phaseChanges' && length === LEGACY_MATERIALS * 4,
  };
}
function check(ok: unknown, problem: string): asserts ok {
  if (!ok) throw new RangeError('PHS3 checkpoint: ' + problem);
}
function obj(value: unknown) { return value as Record<string, unknown>; }

function profile(sim: SimulationEngine, structures: GameStructures, hostContact = false) {
  const stencil = obj(sim.airflow.stencil);
  check(!stencil.worker && !stencil.busy, 'quiescent synchronous stencil required');
  check(!structures.support?.busy && (hostContact || !obj(structures).player),
    'host contact state is outside this checkpoint');
  const hasStructures = Number(!!structures.bodies);
  const collect = Number(structures.snapshot().enabled);
  const climateCadence = Number(!!obj(sim.thermal).climateCadence);
  const bound = Number(obj(structures).world === sim.world);
  check(!hasStructures || bound, 'structure systems are not bound to this world');
  return Uint8Array.of(CHECKPOINT_VERSION, hasStructures, collect, climateCadence, bound);
}

export function captureCheckpoint(
  sim: SimulationEngine, structures: GameStructures, runtime: CheckpointRuntime = {}, hostContact = false,
  quiescentWorker = false,
) {
  check(obj(structures).sim === sim, 'scene belongs to another simulation');
  validateCommands(sim, runtime);
  const { width, height } = sim.world;
  const copy = () => {
    const config = profile(sim, structures, hostContact);
    return { config, ...packGraph({ sim, structures, runtime }, policy(height)) };
  };
  const { config, descriptor, data } = quiescentWorker ? sim.airflow.stencil.withCheckpointData(copy) : copy();
  const hydraulic = hydrostaticFor(sim.world), fields = snapshotElectromagnetic(sim.world);
  if (hydraulic) fields.push({ id: FIELD_SECTION.PRESSURE, version: 1, bytes: hydraulic.snapshotPressure() });
  const faradaic = snapshotFaradaic(sim.world);
  if (faradaic) fields.push(faradaic);
  return {
    width, height, tick: sim.ticks, inputSequence: runtime.inputSequence ?? 0, materialVersion: MATERIAL_VERSION,
    sections: [
      { id: DESCRIPTOR, bytes: descriptor }, { id: LANES, bytes: data }, { id: PROFILE, bytes: config },
      ...packFieldSections(fields),
    ],
  };
}

export async function saveCheckpoint(...args: Parameters<typeof captureCheckpoint>) {
  return encodeSnapshot(captureCheckpoint(...args));
}

function validatePools(sim: SimulationEngine, structures: GameStructures) {
  const rigid = structures.bodies, pool = sim.particles;
  check(Number.isInteger(pool.count) && pool.count >= 0 && pool.count <= CAPACITY, 'particle count');
  const freeCount = obj(pool).freeCount, free = obj(pool).free;
  check(typeof freeCount === 'number' && Number.isInteger(freeCount) && freeCount + pool.count === CAPACITY &&
    free instanceof Uint16Array, 'particle free list');
  const slots = new Uint8Array(CAPACITY);
  const unique = (id: number) => {
    check(id < CAPACITY && !slots[id], 'particle slot'); slots[id] = 1;
  };
  for (let i = 0; i < pool.count; i++) unique(pool.active[i]);
  for (let i = 0; i < freeCount; i++) unique(free[i]);
  if (!rigid) return;
  const recycled = obj(rigid).free;
  check(Array.isArray(recycled) && rigid.count + recycled.length <= BODY_CAP, 'rigid pool capacity');
  check(new Set([...rigid.bodies, ...recycled]).size === rigid.count + recycled.length, 'duplicate rigid body');
  for (const body of rigid.bodies) {
    check(body instanceof RigidBody2D && Number.isInteger(body.n) && body.n >= 24 && body.n <= PIXEL_CAP &&
      body.mask.size === body.n && [...body.mask].every(i => Number.isInteger(i) && i >= 0 && i < sim.world.size),
    'rigid body footprint');
    check(Number.isFinite(body.x) && Number.isFinite(body.y) && Number.isFinite(body.angle), 'rigid body pose');
  }
}

function validateSupport(sim: SimulationEngine, structures: GameStructures) {
  const support = structures.support;
  if (!support) return;
  const scan = obj(obj(support).scan);
  const { head, tail, pages, activeSeed } = scan;
  check(typeof head === 'number' && Number.isInteger(head) && head >= 0 &&
    typeof tail === 'number' && Number.isInteger(tail) && tail >= head && tail <= sim.world.size,
  'support frontier bounds');
  check(Array.isArray(pages) && pages.length <= Math.ceil(sim.world.size / PIXEL_CAP) &&
    pages.every(page => page instanceof Int32Array && page.length === PIXEL_CAP) &&
    pages.length * PIXEL_CAP >= tail, 'support frontier pages');
  check(typeof activeSeed === 'number' && Number.isInteger(activeSeed) &&
    activeSeed >= -1 && activeSeed < sim.world.size, 'support seed');
  for (let i = 0; i < tail; i++) {
    const k = pages[i >> 12][i & 4095];
    check(k >= 0 && k < sim.world.size, 'frontier pixel');
  }
  let warnings = 0;
  for (let i = 0; i < 16; i++) {
    const w = support.warningAt(i);
    if (!w) continue;
    warnings++;
    check(w.count >= 1 && w.count <= PIXEL_CAP && w.seed >= 0 && w.seed < sim.world.size &&
      Number.isInteger(w.dueTick) && w.dueTick >= w.startTick, 'structural warning');
  }
  check(warnings === support.warningCount, 'structural warning count');
}

/** Atomic: checksum and schema checks, then restore into a private freshly wired simulation, with no ticks. */
export async function loadCheckpoint(bytes: Uint8Array): Promise<RestoredSimulation> {
  const parsed = await decodeSnapshot(bytes, { materialVersion: MATERIAL_VERSION, requiredIds: SECTIONS });
  const { width, height, tick, inputSequence } = parsed;
  checkDimensions(width, height);
  const [descriptor, data, header, ...fieldSections] = parsed.sections;
  check(descriptor.id === DESCRIPTOR && data.id === LANES && header.id === PROFILE, 'unexpected base section');
  const fields = readFieldSections(fieldSections);
  const hydraulic = fields[0]?.id === FIELD_SECTION.PRESSURE ? fields.shift() : undefined;
  check(!hydraulic || hydraulic.version === 1, 'unsupported pressure field version');
  const description = descriptor.bytes, lanes = data.bytes, config = header.bytes;
  check(config.length === 5 && config[0] === CHECKPOINT_VERSION &&
    config[4] <= 1 && config[1] <= config[4] && config[2] <= config[1] && config[3] <= 1, 'checkpoint profile');
  const sim = new SimulationEngine(width, height), structures = new GameStructures(sim);
  if (config[4]) {
    structures.bind(!!config[1]);
    if (config[1] && !config[2]) structures.bind(false);
  }
  if (config[3]) sim.thermal.configureClimate();
  const root: RestoredSimulation = { sim, structures, runtime: {} };
  unpackGraph(description, lanes, root, policy(height, fieldSections.length === 0));
  check(root.sim === sim && root.structures === structures &&
    sim.world.width === width && sim.world.height === height &&
    sim.world.size === width * height && sim.ticks === tick &&
    (root.runtime.inputSequence ?? 0) === inputSequence, 'root/header mismatch');
  check(sim.frameEvents === sim.chemistry.events && sim.world.chunks === sim.dirty.chunks &&
    obj(structures).sim === sim && obj(structures).world === (config[4] ? sim.world : undefined) &&
    (!structures.support || obj(structures.support).w === sim.world), 'world linkage');
  const materialLimit = fieldSections.length === 0 ? LEGACY_MATERIALS : MATERIAL_COUNT;
  check(sim.world.mat.every(m => m < materialLimit), 'material id');
  check(profile(sim, structures).every((v, i) => v === config[i]), 'profile/state mismatch');
  sim.world.observations.validate(width, height);
  validateCommands(sim, root.runtime);
  validatePools(sim, structures);
  validateSupport(sim, structures);
  if (hydraulic) setHydrostatic(sim.world, true)?.restorePressure(hydraulic.bytes);
  restoreElectromagnetic(sim.world, fields.filter(s => s.id !== FIELD_SECTION.FARADAY), structures.bodies?.bodies);
  restoreFaradaic(sim.world, fields.find(s => s.id === FIELD_SECTION.FARADAY));
  return root;
}
