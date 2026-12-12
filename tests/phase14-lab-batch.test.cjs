const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { batch } = require('../scripts/run-lab-batch.cjs');
const { LabProbes } = require('../.test-build/lab/LabProbes');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { WATER, heatCapacity } = require('../.test-build/core/materials');

test('14.3 two fresh OS processes stream the same CH1–4, L1–2, R1–2 CSV and digest', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-batch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const delay = path.join(dir, 'mid-run-delay.cjs');
  fs.writeFileSync(delay, `const fs = require('node:fs'), write = fs.writeFileSync;
let rows = 0;
fs.writeFileSync = function (fd, ...args) {
  if (typeof fd === 'number' && ++rows === 4500) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80);
  return write.call(this, fd, ...args);
};
`);
  function launch(name, delayed = false) {
    const output = path.join(dir, name);
    const flags = delayed ? ['--require', delay] : [];
    const log = execFileSync(process.execPath, [...flags, 'scripts/run-lab-batch.cjs', 'scripts/lab-u-tube.json', output]);
    const csv = fs.readFileSync(path.join(output, 'series.csv'));
    const digest = fs.readFileSync(path.join(output, 'series.csv.sha256'));
    const sha = createHash('sha256').update(csv).digest('hex');
    assert.equal(digest.toString(), sha + '  series.csv\n');
    assert.deepEqual(JSON.parse(log), { experiments: 2, rows: 12800, sha256: sha });
    return { csv, digest };
  }
  const first = launch('first');
  assert.deepEqual(launch('second', true), first);
  const [header, ...rows] = first.csv.toString().trimEnd().split('\n');
  assert.doesNotMatch(header, /timestampMs/);
  const fields = header.split(',');
  assert.equal(new Set(fields).size, fields.length);
  assert.equal(rows.length, 12800);
  const flux = { connected: 0, sealed: 0 }, head = {};
  for (let j = 0; j < rows.length; j++) {
    const cols = rows[j].split(',');
    if (cols[2] === "L1") flux[cols[0]] += Number(cols[fields.indexOf("liquidPxPerSec")]) / 60;
    if (cols[0] === "connected") head[cols[2]] = cols[fields.indexOf("liquidPressure")];
    assert.equal(cols.length, fields.length);
    assert.equal(cols[0], j < 6400 ? 'connected' : 'sealed');
    assert.equal(cols[2], ['CH1','CH2','CH3','CH4','L1','L2','R1','R2'][j % 8]);
    assert.equal(+cols[fields.indexOf('tick')], 1 + Math.floor(j % 6400 / 8));
    assert.equal(cols[fields.indexOf('irradiance')], '');
  }
  assert.deepEqual(flux, { connected: 120, sealed: 0 });
  assert.ok(Number(head.CH2) > 0);
  assert.equal(head.CH2, head.CH4);
});

test('14.3 signed flux distinguishes a falling drop from a blocked drop; ring rollover loses no CLI rows', () => {
  const input = { tick: 0, x: 8, y: 4, width: 1, height: 1, material: 'WATER' };
  const base = { seed: 4, width: 24, height: 24, ticks: 607, sections: [[22,12,1,12],[1,12,22,12]] };
  const shelf = { tick: 0, x: 0, y: 9, width: 24, height: 2, material: 'STONE' };
  const result = [];
  batch({ version: 1, experiments: [
    { ...base, id: 'free', commands: [input] },
    { ...base, id: 'blocked', commands: [input, shelf] },
  ] }, row => result.push(row.trimEnd().split(',')));
  const field = result.shift().indexOf('liquidPxPerSec');
  assert.equal(result.length, 607 * 4);
  for (let j = 0; j < result.length; j += 2) {
    assert.equal(Number(result[j][field]) + Number(result[j + 1][field]), 0);
  }
  const volume = name => result.reduce((n, r) => n + (r[0] === name && r[2] === 'L1' ? +r[field] / 60 : 0), 0);
  assert.equal(volume('free'), 1);
  assert.equal(volume('blocked'), 0);
});

test('14.3 regional heat is a capacity-weighted grid anomaly; non-integer point slots are rejected', () => {
  const sim = new SimulationEngine(24, 24), lab = new LabProbes();
  assert.equal(lab.placePoint(1.5, 3, 3, sim), false);
  assert.ok(lab.placeRegion(1, 5, 4, 6, 4, sim));
  for (const x of [5, 6]) {
    sim.world.set(x, 4, WATER);
    sim.world.temp[x + 4 * 24] = x === 5 ? 40 : 10;
  }
  sim.ticks = 1;
  lab.sample(sim);
  const r = lab.history('region', 1);
  assert.equal(r.latest('heatCapacity'), 2 * heatCapacity[WATER]);
  assert.equal(r.latest('sensibleHeat'), Math.fround(10 * heatCapacity[WATER]));
});

test('14.3 reject malformed manifests, bad material names, duplicated IDs and CSV formulas', () => {
  const valid = { id: 'A', seed: 5, width: 32, height: 32, commands: [], ticks: 2, points: [[3,4]] };
  const invalid = [{ id: '=1' }, { ticks: 0 }, { commands: [{ material: 'UNKNOWN' }] },
    { points: [[32,3]] }, { sections: [[2,2,2,2]] }, { poinst: [] }];
  for (const overrides of invalid) {
    assert.throws(() => batch({ version: 1, experiments: [{ ...valid, ...overrides }] }, () => {}), /lab batch/);
  }
  assert.throws(() => batch({ version: 1, experiments: [valid, valid] }, () => {}), /duplicate/);
});
