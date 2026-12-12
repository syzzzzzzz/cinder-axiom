'use strict';

// Run after the test TypeScript build. No imports from the browser demo or its input-journal loader.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { advance, bind, brace, initialise, specs, witness } = require('./phase13-cold-fixtures.cjs');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = state => saveCheckpoint(state.sim, state.structures, state.runtime);
const packet = state => encode(state).then(bytes => Buffer.from(bytes));

async function finish(state) {
  const { end } = specs[state.runtime.fixture];
  advance(state, end);
  const bytes = await packet(state);
  return { final: witness(state), sha256: digest(bytes), binary: bytes.toString('base64') };
}

async function control(name, marker, repair) {
  const state = initialise(name, marker);
  const { at } = specs[name];
  advance(state, at);
  const checkpoint = witness(state);
  if (repair) brace(state);
  // The control never calls the codec between tick 0 and the final tick.
  return { checkpoint, ...await finish(state) };
}

async function writer(name, marker, path) {
  const state = initialise(name, marker);
  advance(state, specs[name].at);
  const checkpoint = witness(state);
  const bytes = await packet(state);
  assert.deepEqual(witness(state), checkpoint, 'saving must not advance or mutate the live simulation');
  assert.equal(bytes.subarray(0, 4).toString(), 'PHS3');
  writeFileSync(path, bytes, { flag: 'wx' });
  return { checkpoint, bytes: bytes.length, sha256: digest(bytes) };
}

function instrument() {
  const calls = { sim: 0, structures: 0 };
  const original = [];
  for (const [type, key] of [[SimulationEngine, 'sim'], [GameStructures, 'structures']]) {
    const method = type.prototype.step;
    original.push(() => { type.prototype.step = method; });
    type.prototype.step = function () {
      calls[key]++;
      throw Error('cold loader attempted a simulation step: ' + key);
    };
  }
  return { calls, stop: () => original.forEach(restore => restore()) };
}

async function negativeControls(live, bytes) {
  const before = await packet(live);
  const errors = {};
  // Re-sign malformed headers so rejecting them cannot be attributed to a failed checksum alone.
  function malformed(at, value) {
    const b = Buffer.from(bytes);
    b.writeUInt32LE(value, at);
    createHash('sha256').update(b.subarray(0, -32)).digest().copy(b, b.length - 32);
    return b;
  }
  const corrupt = Buffer.from(bytes);
  corrupt[corrupt.length - 33] ^= 0x80;
  const probes = {
    truncated: bytes.subarray(0, 48),
    corruption: corrupt,
    wrongVersion: malformed(4, 0xffffffff),
    dimensions: malformed(8, 0xffffffff),
    outOfBounds: malformed(48, 0xffffffff),
  };
  for (const [label, invalid] of Object.entries(probes)) {
    await assert.rejects(() => loadCheckpoint(invalid), err => {
      errors[label] = err.message;
      return true;
    });
    assert.ok(before.equals(await packet(live)), label + ' corrupted the live state');
  }
  return errors;
}

async function reader(path) {
  const guard = instrument();
  const bytes = readFileSync(path);
  const state = await loadCheckpoint(bytes);
  const checkpoint = witness(state);
  const roundtrip = await packet(state);
  if (!bytes.equals(roundtrip)) {
    const off = bytes.findIndex((x, i) => x !== roundtrip[i]);
    throw Error('noncanonical load at byte ' + off + ': ' + digest(bytes) + ' != ' + digest(roundtrip));
  }
  assert.ok(!('inputs' in state.runtime) && !('seed' in state.runtime));
  assert.ok(state.runtime.pendingCommands.every(c => c.tick >= state.sim.ticks), 'history in queue');
  // Capture both alternatives before EITHER takes a step. Only the braced branch receives a new input.
  const repair = state.runtime.fixture === 'warning' ? await loadCheckpoint(bytes) : null;
  const negative = repair ? await negativeControls(state, bytes) : null;
  assert.deepEqual(guard.calls, { sim: 0, structures: 0 });
  guard.stop();
  const result = { checkpoint, calls: guard.calls, negative, sha256AtLoad: digest(roundtrip) };
  if (repair) {
    bind(repair);
    brace(repair);
    result.repair = await finish(repair);
  }
  return { ...result, ...await finish(bind(state)) };
}

function run(...args) {
  // Each invocation is a brand-new OS process. No NODE_OPTIONS preload, shared memory, parent IPC or stdin.
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot ?? '' };
  const child = spawnSync(process.execPath, [__filename, ...args], {
    encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 120000,
    env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr || 'child terminated: ' + child.signal);
  const result = JSON.parse(child.stdout);
  assert.equal(result.pid, child.pid);
  return result;
}

function match(name, control, resumed) {
  assert.deepEqual(resumed.final, control.final, name + ' state witness mismatch');
  const a = Buffer.from(control.binary, 'base64'), b = Buffer.from(resumed.binary, 'base64');
  assert.equal(digest(a), control.sha256);
  assert.equal(digest(b), resumed.sha256);
  assert.equal(resumed.sha256, control.sha256, name + ' full snapshot mismatch');
  assert.ok(a.equals(b), name + ' binary mismatch');
  assert.equal(resumed.final.stream, control.final.stream);
  assert.ok(resumed.final.seq > 0, name + ' stream cannot be empty');
  console.log(name + ' CONTROL final tick=' + control.final.tick + ' fullStateSHA256=' + control.sha256 +
    ' eventStreamSHA256=' + control.final.stream + ' records=' + control.final.seq);
  console.log(name + ' RESTORED final tick=' + resumed.final.tick + ' fullStateSHA256=' + resumed.sha256 +
    ' eventStreamSHA256=' + resumed.final.stream + ' byteEqual=true bytesCompared=' + a.length);
}

function verifyCase(name, marker) {
  const dir = mkdtempSync(join(tmpdir(), 'phs3-'));
  const file = join(dir, 'state.phs3');
  try {
    const reference = run('control', name, marker);
    const a = run('save', name, marker, file);
    assert.deepEqual(readdirSync(dir), ['state.phs3']);
    assert.equal(reference.checkpoint.sentinel, marker);
    assert.deepEqual(a.checkpoint, reference.checkpoint);
    const at = a.checkpoint;
    console.log(name + ' CONTROL pid=' + reference.pid + ' uninterrupted=true');
    console.log(name + ' A pid=' + a.pid + ' exit=0 files=1 PHS3 bytes=' + a.bytes +
      ' snapshotSHA256=' + a.sha256 + ' checkpoint=' + JSON.stringify(at));
    const b = run(file); // The single opaque path is B's ONLY command-line input.
    assert.equal(new Set([reference.pid, a.pid, b.pid]).size, 3);
    assert.equal(b.sha256AtLoad, a.sha256);
    assert.deepEqual(b.checkpoint, at);
    console.log(name + ' B pid=' + b.pid + ' argv=[state.phs3] initialSeed=absent historyInputs=0' +
      ' preLoadSimSteps=' + b.calls.sim + ' preLoadStructureSteps=' + b.calls.structures +
      ' tick=' + b.checkpoint.tick + ' marker=' + b.checkpoint.sentinel + ' immediateByteEqual=true');
    match(name, reference, b);
    if (name === 'warning') {
      assert.deepEqual(at.cues, [[2, 'stress']]);
      assert.equal(at.spalls, 1);
      assert.deepEqual(b.final.cues, [[2, 'stress'], [32, 'splash']]);
      assert.equal(b.final.extraction, 18);
      assert.equal(b.final.settled, 71);
      assert.equal(b.final.spalls, 1);
      assert.equal(b.final.water, 1204);
      console.log('warning PASS stress=2 extraction=18 splash=32 settled=71 spall=1 water=1204');
      const braced = run('brace', name, marker);
      match('brace', braced, b.repair);
      assert.deepEqual(b.repair.final.cues, [[2, 'stress']]);
      assert.equal(b.repair.final.extraction, null);
      assert.equal(b.repair.final.warnings + b.repair.final.bodies, 0);
      console.log('brace PASS immediateInputTick=2 collapseCanceled=true splash=false');
      console.log('negative PASS atomic=true unchangedAfterEach=true errors=' + JSON.stringify(b.negative));
    } else if (name === 'general') {
      assert.ok(at.pendingCommands > 0 && b.final.pendingCommands === 0);
      assert.equal(b.final.tick, 1000);
      assert.ok(b.final.seq > at.seq);
      console.log('general PASS cold=500 final=1000 pendingCommands=' + at.pendingCommands + ' remaining=0');
    } else {
      assert.ok(at.activeSearch && at.activeSearch.head > 0 && at.activeSearch.head < at.activeSearch.tail);
      assert.ok(at.spalls > 0 && at.activeParticles > 0);
      assert.equal(at.visitedLastStep, 8192);
      if (name === 'releasing') assert.ok(at.activeSearch.jobSlot >= 0 && at.bodies > 0);
      assert.ok(b.final.spalls > at.spalls && b.final.seq > at.seq);
      assert.equal(b.final.spalls - reference.final.spalls, 0);
      assert.equal(b.final.cues.length - reference.final.cues.length, 0);
      console.log(name + ' PASS activeFrontier=' + JSON.stringify(at.activeSearch) +
        ' spalls=' + at.spalls + '->' + b.final.spalls + ' duplicateSpalls=0 duplicateEvents=0' +
        ' cues=' + JSON.stringify(b.final.cues));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main(args) {
  if (args.length === 1 && args[0].endsWith('.phs3')) return reader(args[0]);
  if (args[0] === 'save') return writer(args[1], Number(args[2]), args[3]);
  if (args[0] === 'control' || args[0] === 'brace') return control(args[1], Number(args[2]), args[0] === 'brace');
  assert.ok(!args.length || (args.length === 2 && args[0] === '--marker'), 'Use [--marker uint32]');
  const marker = args.length ? Number(args[1]) : randomBytes(4).readUInt32LE() || 1;
  assert.ok(Number.isInteger(marker) && marker > 0 && marker <= 0xffffffff);
  console.log('PHS3 cold verification node=' + process.version + ' marker=' + marker);
  for (const name of Object.keys(specs)) verifyCase(name, marker);
  console.log('PASS independent cold restore; no browser storage or replay journal');
}

if (require.main === module) main(process.argv.slice(2)).then(result => {
  if (result) process.stdout.write(JSON.stringify({ pid: process.pid, ...result }));
}).catch(err => {
  console.error(err.stack);
  process.exitCode = 1;
});
