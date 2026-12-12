const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { checkHygiene } = require('../scripts/lint-hygiene.cjs');
const { checkKernelBoundary } = require('../scripts/check-kernel-boundary.cjs');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { MaterialAudioFrame } = require('../.test-build/audio/MaterialAudioFrame');

test('Phase 13 prevents new kernel edges through aliases, re-exports and dynamic imports', t => {
  const root = mkdtempSync(join(tmpdir(), 'kernel-boundary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (file, content) => {
    const where = join(root, file);
    mkdirSync(dirname(where), { recursive: true });
    writeFileSync(where, content);
    return where;
  };
  put('tsconfig.json', JSON.stringify({
    include: ['src'],
    compilerOptions: {
      types: [], module: 'ESNext', moduleResolution: 'Bundler', paths: { '@/*': ['./src/*'] },
    },
  }));
  put('src/main.ts', "import './core/world';\n");
  put('src/audio/mix.ts', 'export const mixer = 1;\n');
  put('src/ui/hud.ts', 'export const hud = 1;\n');
  put('src/gameplay/rule.ts', 'export type Rule = number;\n');
  put('src/core/worker.ts', 'export default 1;\n');
  const kernel = put('src/core/world.ts', "import './worker?worker';\n");
  const base = checkHygiene(root).limits.filter(x => x.includes('kernel'));
  assert.deepEqual(base, []);
  writeFileSync(kernel, [
    "export { mixer } from '@/audio/mix';",
    "export type R = import('../gameplay/rule').Rule;",
    "void import('@/ui/hud?raw');",
    "declare const variableName: string;",
    'void import(variableName);',
  ].join('\n'));
  const errors = checkHygiene(root).limits.join('\n');
  for (const path of ['audio/mix', 'gameplay/rule', 'ui/hud']) assert.ok(errors.includes('-> src/' + path));
  assert.match(errors, /nonliteral kernel module reference/);
  assert.deepEqual(checkKernelBoundary(root, [], {}, new Set(['old edge'])),
    ['remove obsolete kernel migration debt: old edge']);
});

test('Phase 13 material observations preserve counts, positions and audio deltas over resize', () => {
  const sim = new SimulationEngine(40, 28);
  const mixer = new MaterialAudioFrame();
  sim.recordMaterialAudio('iceMelt', 3, 4);
  sim.recordMaterialAudio('iceMelt', 5, 6);
  sim.recordMaterialAudio('crystalShatter', 11, 12);
  const first = {};
  mixer.sample(sim, first);
  assert.equal(first.iceMeltCount, 2);
  assert.equal(first.crystalBreakCount, 1);
  assert.deepEqual(first.materialPoints.iceMelt, { x: 5, y: 6 });
  assert.deepEqual(first.materialPoints.crystalShatter, { x: 11, y: 12 });
  sim.resize(24, 24);
  assert.equal(sim.chemistry.onMaterialChange, sim.recordMaterialAudio);
  assert.equal(sim.explosions.onMaterialChange, sim.recordMaterialAudio);
  sim.recordMaterialAudio('woodBreak', 15, 8);
  const second = {};
  mixer.sample(sim, second);
  assert.equal(second.woodBreakCount, 1);
  assert.equal(second.iceMeltCount, undefined);
  assert.deepEqual(second.materialPoints.woodBreak, { x: 15, y: 8 });
  assert.notEqual(first.materialPoints, sim.materialPoints);
});

test('Phase 13 current JS solver advances 1000 fixed ticks in Node and repeats sampled field hashes', () => {
  const { createHash } = require('node:crypto');
  const M = require('../.test-build/core/materials');
  assert.equal(typeof window, 'undefined');
  assert.equal(typeof document, 'undefined');
  function replay() {
    const sim = new SimulationEngine(96, 64);
    const w = sim.world;
    for (let x = 0; x < w.width; x++) w.set(x, 62, M.STONE);
    sim.dirty.curr.rect(0, 0, 95, 63);
    let state = 0x13254085;
    const drop = [M.WATER, M.OIL, M.SAND, M.FIRE];
    const sampled = [];
    for (let i = 0; i < 1000; i++) {
      if (i % 5 === 0) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const x = 12 + state % 70;
        w.set(x, 10, drop[(state >>> 8) % drop.length]);
        sim.dirty.paint(x, 10);
      }
      sim.step();
      if (i !== 499 && i !== 999) continue;
      const h = createHash('sha256');
      const air = sim.airflow, gas = sim.atmosphere;
      const lanes = [w.mat, w.flags, w.temp, w.tempFraction, w.phaseHeat, w.moisture, w.acidStrength, w.charge,
        w.burn, w.life, w.flowDir, air.vx, air.vy, air.pressure, gas.oxygen, gas.fuelGas];
      for (const lane of lanes) h.update(Buffer.from(lane.buffer, lane.byteOffset, lane.byteLength));
      sampled.push(h.digest('hex'));
    }
    assert.equal(sim.ticks, 1000);
    assert.ok(w.mat.some(value => value === M.OIL || value === M.WATER));
    assert.notEqual(sampled[0], sampled[1]);
    return sampled;
  }
  assert.deepEqual(replay(), replay());
});

test('kernel boundary denies unknown host folders, ambient paths, browser globals and old waivers', t => {
  const root = mkdtempSync(join(tmpdir(), 'kernel-deny-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'src/core/world.ts');
  mkdirSync(dirname(file), { recursive: true });
  mkdirSync(join(root, 'src/plugin'), { recursive: true });
  writeFileSync(join(root, 'src/plugin/vendor.ts'), 'export const api = 1;');
  writeFileSync(file, [
    '/// <reference path="../plugin/vendor.ts" />',
    "export { api } from '../plugin/vendor';",
    'globalThis["window"]; new AudioContext();',
  ].join('\n'));
  const edge = 'src/core/world.ts -> src/plugin/vendor.ts';
  const errors = checkKernelBoundary(root, [file], {}, new Set([edge]));
  assert.ok(errors.includes('kernel host dependency: ' + edge));
  assert.ok(errors.includes('kernel host reference: ' + edge));
  assert.ok(errors.some(e => e.includes('AudioContext')));
  assert.ok(errors.some(e => e.includes('window')));
});
