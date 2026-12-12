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
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const { MAGNET, AC_COIL } = require('../.test-build/core/materials');

test('14.5 independent processes reproduce all instrument CSV bytes, including passive and AC controls', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-fields-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function execute(id) {
    const dest = path.join(dir,id);
    const log = execFileSync(process.execPath, ['scripts/run-lab-batch.cjs','scripts/lab-six-fields.json',dest]);
    const csv = fs.readFileSync(path.join(dest,'series.csv'));
    const digest = fs.readFileSync(path.join(dest,'series.csv.sha256'));
    const sha256 = createHash('sha256').update(csv).digest('hex');
    assert.equal(digest.toString(),sha256+'  series.csv\n');
    assert.deepEqual(JSON.parse(log),{ experiments:6, rows:1520, sha256 });
    return { csv, digest };
  }
  const a = execute('a');
  assert.deepEqual(a,execute('b'));
  const [header,...rows] = a.csv.toString().trimEnd().split('\n').map(row=>row.split(','));
  function values(name,key,id) {
    const col = header.indexOf(key);
    assert.ok(col >= 0);
    const picked = rows.filter(r => r[0] === name && (!id || r[2] === id) && r[col] !== '').map(r=>+r[col]);
    assert.ok(picked.length && picked.every(Number.isFinite));
    return picked;
  }
  for (const key of ['magneticMagnitude','eddyHeat','fluxRate','magneticFlux']) {
    assert.ok(values('induction',key).some(v=>v>0));
    assert.ok(values('coilAbsent',key).every(v=>v===0));
  }
  assert.equal(values('induction','fluxRate').length,39);
  for (const key of ['alkalinity','charge']) {
    assert.ok(values('aqueous',key).some(v=>v>0));
    assert.ok(values('subthreshold',key).every(v=>v===0));
  }
  for (const key of ['currentDensity','electricHeat','totalCurrent']) {
    assert.ok(values('galvanic',key).some(v=>v!==0));
    assert.ok(values('open',key).every(v=>v===0));
  }
  for (const name of ['aqueous','galvanic']) {
    const forward = values(name,'totalCurrent','L1'), reversed = values(name,'totalCurrent','L2');
    assert.ok(forward.every((v,j)=>v === -reversed[j]));
  }
  assert.ok(values('open','voltage').some(v=>v>.77));
});

test('14.5 point B and clipped-region flux compare to solver, no missing field reported as zero', () => {
  const s = new SimulationEngine(48,36), w = s.world, lab = new LabProbes();
  lab.placePoint(1,14,12,s);
  lab.placeRegion(1,20,18,9,11,s);
  s.ticks = 1;
  lab.sample(s);
  const point = lab.history('point',1), area = lab.history('region',1);
  assert.ok(Number.isNaN(point.latest('voltage')) && Number.isNaN(area.latest('magneticFlux')));
  const em = setElectromagnetism(w,true);
  w.set(12,12,MAGNET);
  w.set(17,13,AC_COIL);
  let prev = NaN;
  for (let t=2;t<7;t++) {
    s.ticks = t;
    em.magnetic.step(t);
    lab.sample(s);
    const b = em.magnetic;
    assert.equal(point.latest('magneticX'),Math.fround(b.magneticX(14,12)));
    assert.equal(point.latest('magneticY'),Math.fround(b.magneticY(14,12)));
    assert.equal(point.latest('magneticZ'),Math.fround(b.magneticZ(14,12)));
    const { flux } = b.flux({x0:9,x1:20,y0:11,y1:18});
    assert.equal(area.latest('magneticFlux'),Math.fround(flux));
    assert.equal(area.latest('fluxRate'),Math.fround((flux-prev)*60));
    prev = flux;
  }
});

test('14.5 batch rejects invalid mode combinations and invalid potential', () => {
  const base = {id:'bad',seed:1,width:32,height:32,ticks:1,commands:[],points:[[2,2]]};
  for (const args of [{faradaic:true},{electromagnetic:'yes'},{electromagnetic:true,voltage:[1,2,Infinity]}]) {
    assert.throws(()=>batch({version:1,experiments:[{...base,...args}]},()=>{}), /lab batch/);
  }
});
