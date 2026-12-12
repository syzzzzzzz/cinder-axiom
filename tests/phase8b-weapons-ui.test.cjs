const test = require('node:test');
const assert = require('node:assert/strict');
const { Wands } = require('../.test-build/gameplay/Wands');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { RoguelikeRun } = require('../.test-build/gameplay/RoguelikeRun');
const { GroundGearPool } = require('../.test-build/gameplay/GroundGear');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { SPELL_METADATA } = require('../.test-build/gameplay/SpellMetadata');
const { MODIFIER_NAMES, PROJECTILE_NAMES, spells } = require('../.test-build/gameplay/WandCatalog');
const { AMPS } = require('../.test-build/gameplay/WandChains');
const M = require('../.test-build/core/materials');
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, 'expected ' + a + ' ≈ ' + b);
const six = ['THERMITE_LANCE', 'CRYO_JET', 'TAR_WEB', 'ETHER_BOMB', 'MUD_GLOB', 'PRISM_BEAM'];
const cn = /[\u3400-\u9fff]/;
test('8B: every live spell/trigger/amplifier has complete and concise Chinese tactical metadata', () => {
  const physical = new Set('点燃 低温 熔穿 造水 粘滞 挥发 强气流 导热 导电 折射 筑墙 高反噬'.split(' '));
  const roles = [[MODIFIER_NAMES, 'trigger'], [PROJECTILE_NAMES, 'payload'], [AMPS, 'modifier']];
  for (const [registry, role] of roles) for (const id of Object.keys(registry)) {
    const m = SPELL_METADATA[id];
    assert.ok(m, 'missing: ' + id);
    assert.equal(m.id, id);
    assert.equal(m.role, role);
    for (const key of ['name', 'summary', 'comboTip']) assert.match(m[key], cn, id + ':' + key);
    assert.ok([...m.summary].length <= 28 && [...m.comboTip].length <= 36, id);
    assert.ok(m.tags.length && m.tags.every(t => physical.has(t)) && m.statsText.length, id);
  }
  for (const [i, p] of six.entries()) {
    assert.ok(spells[p] && cn.test(SPELL_METADATA[p].tradeoff), p);
    assert.equal(spells[p][0], [34, 18, 22, 26, 16, 30][i], p + ' mana');
    assert.equal(spells[p][1], [18, 6, 4, 5, 8, 22][i], p + ' direct damage');
  }
});

function beam(walls, media, targets = []) {
  const s = new SimulationEngine(360, 200), w = new Wands();
  for (const x of walls) for (let y = 1; y < 199; y++) s.world.set(x, y, M.PRISM_CRYSTAL);
  for (const m of media) s.world.set(m.x, 100, m.type);
  w.configure(0, 'NONE', 'PRISM_BEAM');
  w.step(s, 15, 100, 310, 100, true, targets);
  assert.equal(w.casts, 1);
  return { s, rays: w.lastPrismRays };
}
test('8B: one real prism produces three directed beams that damage three separate enemies', () => {
  const targets = [new Enemy('MIST_DAMPENER', 108, 77), new Enemy('MIST_DAMPENER', 108, 97),
    new Enemy('MIST_DAMPENER', 108, 117)];
  const hp = targets.map(t => t.hp);
  const { rays } = beam([64], [], targets);
  const roots = rays.filter(r => r.depth === 0), child = rays.filter(r => r.depth === 1);
  assert.equal(roots.length, 1);
  assert.equal(child.length, 3);
  assert.equal(rays.length, 4);
  approx(roots[0].range, 240);
  const angles = child.map(r => r.angle * 180 / Math.PI).sort((a, b) => a - b);
  [-25, 0, 25].forEach((x, i) => approx(angles[i], x));
  child.forEach(r => { approx(r.damage, 22 * 0.55); approx(r.range, 240 * 0.55); });
  targets.forEach((t, i) => approx(hp[i] - t.hp, 22 * 0.55));
});

test('8B: extra prism layers stop recursion at depth two and smoke/steam halve delivered damage', () => {
  const { rays } = beam([50, 80, 109], []);
  assert.equal(rays.filter(r => r.depth === 2).length, 9);
  assert.equal(rays.length, 13);
  assert.equal(Math.max(...rays.map(r => r.depth)), 2);
  for (const r of rays.filter(r => r.depth === 2)) {
    approx(r.range, 240 * 0.55 ** 2);
    approx(r.damage, 22 * 0.55 ** 2);
  }
  for (const type of [M.AIR, M.SMOKE, M.STEAM]) {
    const t = new Enemy('MIST_DAMPENER', 66, 96), start = t.hp;
    beam([], [{ x: 46, type }], [t]);
    approx(start - t.hp, type === M.AIR ? 22 : 11);
  }
});

function shrine(gold) {
  const r = new RoguelikeRun(), w = new Wands();
  r.start('8b-anvil');
  r.chooseKit(w, 'oil');
  r.addLoot(gold, 0, 0);
  assert.ok(r.reachExit({ hp: 50 }));
  return { r, w, a: r.anvil };
}
test('8B: reforge previews and cancellations are free; confirm debits, changes one matching slot and caps at two', () => {
  const { r, w, a } = shrine(200);
  const slot = w.slots[w.selected], start = [slot.modifier, slot.projectile, slot.amplifier];
  const price = 35 + 15 * r.floor;
  assert.equal(a.cost(r.floor), price);
  a.quote(r, w, 1);
  assert.ok(a.preview);
  assert.equal(r.gold, 200);
  a.cancel();
  assert.equal(slot.projectile, start[1]);
  assert.ok(!a.commit(r, w));
  for (let i = 0; i < 2; i++) {
    const before = slot.projectile;
    a.quote(r, w, 1);
    assert.ok(a.commit(r, w));
    assert.ok(Object.hasOwn(PROJECTILE_NAMES, slot.projectile));
    assert.notEqual(slot.projectile, before);
    assert.deepEqual([slot.modifier, slot.amplifier], [start[0], start[2]]);
    assert.equal(r.gold, 200 - (i + 1) * price);
  }
  a.quote(r, w, 1);
  assert.ok(!a.commit(r, w));
  assert.equal(a.used, 2);
  const poor = shrine(price - 1);
  poor.a.quote(poor.r, poor.w, 0);
  assert.ok(!poor.a.commit(poor.r, poor.w));
  assert.equal(poor.r.gold, price - 1);
});

test('8B: one real bottle infuses five successful casts, not blocked trigger pulls', () => {
  const r = new RoguelikeRun(), w = new Wands(), s = new SimulationEngine(180, 90);
  r.start('8b-ground-bottle');
  r.chooseKit(w, 'oil');
  const a = r.anvil, player = { x: 0, y: 4, hp: 50 };
  const items = new GroundGearPool({ run: r, wizard: { player, wands: w }, sim: s });
  items.items.push({ kind: 'bottle', bottle: 'CRYO_GEL', x: 31, y: 10, price: 0 });
  assert.ok(!items.collect(), 'exactly 28px away is out of reach');
  player.x++;
  assert.ok(items.collect());
  assert.ok(!items.collect());
  assert.equal(a.bottles.CRYO_GEL, 1);
  assert.ok(!a.infuse(r, w, 'CRYO_GEL'), 'no anvil outside the shrine');
  assert.ok(r.reachExit(player));
  const slot = w.slots[w.selected];
  w.configure(w.selected, 'NONE', 'SPARK_BOLT');
  assert.ok(!a.infuse(r, w, 'ETHER'));
  assert.ok(a.infuse(r, w, 'CRYO_GEL'));
  assert.equal(a.bottles.CRYO_GEL, 0);
  assert.equal(slot.infusion.remaining, 5);
  slot.mana = 0;
  w.step(s, 20, 40, 55, 40, true);
  assert.equal(w.casts, 0);
  assert.equal(slot.infusion.remaining, 5);
  slot.mana = slot.manaMax;
  for (let n = 1; n <= 6; n++) {
    while (slot.cooldown > 0) w.step(s, 20, 40, 55, 40, false);
    const y = 10 + n * 10;
    for (let a = 0; a < 90; a++) s.world.set(90, a, M.STONE);
    w.step(s, 20, y, 140, y, true);
    assert.equal(slot.infusion?.remaining ?? 0, Math.max(0, 5-n), 'reserve at trigger');
    assert.equal(s.world.mat.indexOf(M.CRYO_GEL), -1, 'nothing painted at the muzzle or before impact');
    for (let t = 0; t < 45; t++) w.step(s, 20, y, 140, y, false);
    assert.equal(w.casts, n);
    assert.equal(slot.infusion?.remaining ?? 0, Math.max(0, 5 - n));
    const pixels = s.world.mat.indexOf(M.CRYO_GEL);
    assert.equal(pixels !== -1, n <= 5, 'real terminal deposits for the first five casts only');
    for (let i = 0; i < s.world.size; i++) if (s.world.mat[i] === M.CRYO_GEL) {
      const x = i % s.world.width;
      assert(x >= 82 && x < 90, 'liquid lands on incident side at the terminal contact');
      s.world.set(x, Math.floor(i / s.world.width), M.AIR);
    }
  }
});

test('8B: live payload casts deposit actual material, heat or vapor at a wall instead of visual-only effects', () => {
  for (const [p, m, expected] of [
    ['THERMITE_LANCE', M.THERMITE, 18], ['CRYO_JET', M.CRYO_GEL, 14],
    ['TAR_WEB', M.STICKY_TAR, null], ['ETHER_BOMB', M.ETHER, null], ['MUD_GLOB', M.MUD, 144],
  ]) {
    const s = new SimulationEngine(160, 120), w = new Wands();
    for (let y = 0; y < 120; y++) s.world.set(47, y, M.STONE);
    assert.ok(w.configure(0, 'NONE', p));
    w.step(s, 22, 52, 100, 52, true);
    for (let t = 0; t < 90; t++) w.step(s, 22, 52, 100, 52, false);
    const count = s.world.mat.reduce((n, x) => n + (x === m), 0);
    if (expected !== null) assert.equal(count, expected, p);
    else assert.ok(count > 1, p);
    if (p === 'THERMITE_LANCE') assert.ok(s.world.temp.some((temp, i) => temp === 900 && s.world.mat[i] === m));
    if (p === 'ETHER_BOMB') assert.ok(s.atmosphere.fuelGas.some(fuel => fuel >= 0.44999));
  }
});

test('8B: a paid volley reserves once, prism children do not infuse, and missed shots expire physically', () => {
  function volley(id, modifier, wall) {
    const s = new SimulationEngine(320,180), w = new Wands();
    s.world.mat.fill(M.AIR);
    w.startAbyssKit(); w.configure(0,modifier,id);
    if (wall) for (let y=0; y<180; y++) s.world.set(64,y,wall);
    const slot=w.slots[0]; slot.mana=slot.manaMax=300; slot.infusion={element:'ETHER',remaining:5};
    for(let t=0;t<65;t++) w.step(s,20,90,180,90,t===0);
    assert.equal(slot.infusion.remaining,4);
    const coords=[];
    for(let i=0;i<s.world.size;i++) if(s.world.mat[i]===M.ETHER) coords.push([i%320,Math.floor(i/320)]);
    assert(coords.length>0);
    // Each terminal spray is a single local footprint even when 3 independent carriers/rays end far apart.
    assert(Math.max(...coords.map(q=>q[1])) - Math.min(...coords.map(q=>q[1])) <= 7);
    return {coords,w};
  }
  const triple=volley('SPARK_BOLT','TRIPLE_CAST',M.STONE);
  assert.equal(triple.w.shots,3);
  assert(triple.coords.every(([x])=>x>=56 && x<64));
  const prism=volley('PRISM_BEAM','NONE',M.PRISM_CRYSTAL);
  assert.equal(prism.w.lastPrismRays.length,4);
  assert(prism.coords.every(([x])=>x>=56 && x<64));
  const missed=volley('SPARK_BOLT','NONE',null);
  assert(missed.coords.every(([x])=>x>=192 && x<=200));
});
