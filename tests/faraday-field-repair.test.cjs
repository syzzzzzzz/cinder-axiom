const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = k => require(path.join(process.env.MININOITA_TEST_BUILD || path.resolve('.test-build'), k));
const M = load('core/materials');
const { DETACHED } = load('core/Acid');
const { SimulationEngine } = load('core/SimulationEngine');
const { PhysicalBoss } = load('gameplay/PhysicalBoss');
const { PhysicalBossStorm } = load('gameplay/PhysicalBossStorm');
const { nodeFixture, hallBox } = load('gameplay/PhysicalBossHall');
const { wayfinderTarget } = load('gameplay/EncounterTrail');
const pilot = { x: 512, y: 704, width: 6, height: 12, hurt() {} };
const at = (x, y) => ({ ...pilot, x: x - 3, y: y - 6 });

test('Faraday uses a read-only, phase/identity-checked target (not proximity to any boss)', () => {
  const s = new SimulationEngine(1056, 840), b = new PhysicalBoss(s, true);
  for (const a of b.anchors) nodeFixture(s, a.x);
  const d = { wizard: { player: at(642,704) }, boss: b, layout: { exit: {x:1,y:2,width:3,height:4} } };
  const w = s.world, bytes = w.mat.slice(), player = d.wizard.player;
  const first = b.supplyTarget(player), next = b.supplyTarget(at(800,704));
  assert.equal(first.id, 0);
  assert.equal(next.id, 1);
  assert.deepEqual(wayfinderTarget(d), {x:644,y:704,kind:'boss'});
  assert.equal(b.supplyTarget(at(644,750)), undefined, 'strict reach');
  assert.equal(b.supplyTarget({...player,dead:true}), undefined);
  assert.equal(b.supply(at(800,704),first), false, 'never actuate a different socket from the displayed one');
  assert.deepEqual(w.mat, bytes);
  assert.equal(b.supply(player, first), true);
  assert.equal(w.mat[704*w.width+644], M.AC_COIL);
  assert.equal(b.supplyTarget(player), undefined, 'installed socket no longer steals the kick');
  assert.equal(b.supply(player,first), false);
  assert.equal(wayfinderTarget(d).x, 800);
  w.set(644, 711, M.AIR); // A live coil, but its cold solder bridge was cut.
  const repair = b.supplyTarget(player);
  assert.equal(repair.kind, 'repair');
  assert.equal(w.mat[711*w.width+644], M.AIR, 'preview must not repair');
  assert.equal(b.supply(player, first), false, 'old coil action cannot perform a new repair');
  assert.equal(b.supply(player, repair), true);
  assert.equal(w.mat[711*w.width+644], M.SOLDER);
  assert.equal(w.mat[704*w.width+644], M.AC_COIL);
  assert.equal(b.supplyTarget(player), undefined);
  w.set(788,704,M.VOLTAGE_SRC);
  assert.equal(b.supplyTarget(at(800,704)), undefined, 'existing powered alternative is not overwritten');
  assert.equal(wayfinderTarget(d).x, 956);
});

test('missed iron rounds deposit exactly one loose metal quantum; lane stays usable after 64 volleys', () => {
  const s = new SimulationEngine(904, 840), storm = new PhysicalBossStorm();
  const w = s.world, audit = {}, steps = [];
  storm.flight.onTrace = (event,x,y) => {
    audit[event] = (audit[event] || 0) + 1;
    if (event === 'deposit') {
      assert.equal(w.mat[y*w.width+x], M.IRON);
      assert.ok(w.flags[y*w.width+x] & DETACHED); steps.push([x,y]);
    }
  };
  hallBox(s,765,700,72,4,M.STONE);
  s.setActiveWindow(760,640,841,724);
  const flight = storm.flight, magnetic = { kelvinY: () => 0 };
  for (let n = 0; n < 64; n++) {
    flight.launch(s);
    assert.ok(flight.y);
    for (let i = 0; flight.y && i < 170; i++) assert.equal(flight.advance(s, pilot, magnetic, 8), false);
    assert.equal(flight.y, 0);
    for (let i = 0; i < 5; i++) s.step();
  }
  assert.equal(audit.attempt, 64); assert.equal(audit.launch, 64); assert.equal(audit.outbound, 64);
  assert.equal(audit.impact, 64); assert.equal(audit.deposit, 64); assert.equal(audit.return, undefined);
  assert.equal(w.mat.reduce((n,m)=> n+Number(m===M.IRON),0),64);
  let nearPort=0; for(let y=659;y<672;y++) if(w.mat[y*w.width+800]===M.IRON)nearPort++;
  assert.equal(nearPort,0);
  console.log(JSON.stringify({case:'loose impact/64 missed shots',audit,nearPort,iron:64}));
});

test('pre-existing plug and new wall survive: blocked attempts never tunnel or free the core; late magnet returns iron',
  () => {
    const s = new SimulationEngine(904, 840);
    let storm = new PhysicalBossStorm();
    storm.activate(s);
    hallBox(s,800,656,1,58,M.IRON);
    hallBox(s,797,660,1,1,M.STONE); hallBox(s,803,660,1,1,M.STONE);
    let age=0;
    const events=[];
    const trace=(event,x,y)=>{ if(event!=='substep') events.push({event,x,y,age}); };
    storm.flight.onTrace=trace;
    const ticks=n=>{for(let i=0;i<n;i++){s.ticks++; storm.step(s,pilot,++age);}};
    ticks(140);
    assert.equal(events.filter(e=>e.event==='blocked').length,2);
    assert.equal(storm.recovered,'');
    assert.equal(storm.shard,0);
    s.world.set(797,660,M.AIR); // The player removes one stopper. Never clear the real central column.
    assert.ok(storm.counter(s)); assert.equal(storm.counter(s),false);
    ticks(180+45-age); // First tick of an actual off-centre shot under the installed magnet.
    assert.equal(storm.flight.x,797);
    assert.ok(storm.shard);
    const save=storm.save(), copy=new PhysicalBossStorm();
    copy.restore(save); assert.deepEqual(copy.save(),save);
    storm=copy; storm.flight.onTrace=trace;
    for(let i=0;i<95 && !storm.recovered;i++)ticks(1);
    assert.equal(storm.recovered,'磁反制');
    assert.equal(events.filter(e=>e.event==='return').length,1);
    assert.equal(s.world.mat[660*s.world.width+803],M.STONE);
    for(let y=656;y<=713;y++)assert.equal(s.world.mat[y*s.world.width+800],M.IRON);
    console.log(JSON.stringify({case:'legacy plug/protected wall/cold resume off-axis',events}));
});

test('a collision on the return path is not a strike on the core; blocked settling keeps the payload', () => {
  const s=new SimulationEngine(904,840), {flight}=new PhysicalBossStorm();
  flight.x=800; flight.y=659.6; flight.pulled=true; flight.velocity=-1;
  hallBox(s,799,657,3,4,M.GLASS);
  assert.equal(flight.advance(s,pilot,{kelvinY:()=>0},8),false);
  assert.ok(flight.lodged); assert.equal(flight.y,659.6);
  s.world.set(801,659,M.AIR);
  assert.equal(flight.advance(s,pilot,{kelvinY:()=>0},8),false);
  assert.equal(flight.y,0); assert.equal(s.world.mat[659*s.world.width+801],M.IRON);
  assert.equal(s.world.mat[658*s.world.width+800],M.GLASS);
});

test('the bounded muzzle survey cannot alias a row in undersized worlds, or restore invalid projectiles', () => {
  const storm = new PhysicalBossStorm(), s = new SimulationEngine(64, 64), good = storm.save();
  assert.equal(storm.flight.port(s), undefined);
  for (const invalid of [{ velocity: 1e300 }, { shardY: 17 }, { lane: 900 }, { lodged: true }]) {
    assert.throws(() => new PhysicalBossStorm().restore({ ...good, ...invalid }), RangeError);
  }
});
