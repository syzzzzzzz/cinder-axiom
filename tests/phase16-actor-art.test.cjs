const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = key => require(path.join(root, key));
const { Enemy, enemyStats } = load('gameplay/EnemyBody');
const { drawEnemySprites } = load('gameplay/EnemySprites');
const { drawBossBody } = load('gameplay/BossSprites');
const { warningFraction, warningRadius } = load('gameplay/SpriteSignals');

// Small deterministic world-space recording context. Never samples gameplay randomness.
function capture(draw) {
  const commands = [];
  const ctx = { save() {}, restore() {}, fillStyle: '', translate() {}, scale() {},
    rotate(n) { assert.ok(Number.isFinite(n)); commands.push(['turn', n]); },
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isFinite));
      assert.ok(w > 0 && h > 0);
      commands.push([this.fillStyle, x, y, w, h]);
    } };
  draw(ctx);
  return commands;
}
const render = (enemy, tick = 7, corpse = false) => capture(c => drawEnemySprites(c, tick, [enemy], corpse));
const glyph = frame => frame.some(([color]) => color === '#fffcc2');
const pure = frame => frame.length > 0 && frame.every(([color]) => color === '#ffffff' || color === 'turn');

test('16.1 | each actor has a deterministic moving silhouette, not a palette swap or RNG pose', () => {
  const unique = new Set(), poses = {};
  for (const kind of Object.keys(enemyStats)) {
    const e = new Enemy(kind, 80, 80);
    const state = JSON.stringify(e);
    const variants = new Set();
    for (let t = 0; t < 72; t += 6) {
      const a = render(e, t);
      assert.deepEqual(a, render(e, t));
      assert.ok(!glyph(a));
      const shape = JSON.stringify(a.map(v => v.slice(1)));
      if (t === 0) unique.add(shape);
      variants.add(shape);
    }
    poses[kind] = variants.size;
    assert.ok(variants.size > 1, kind);
    assert.equal(state, JSON.stringify(e));
  }
  assert.equal(unique.size, Object.keys(enemyStats).length);
  console.log(JSON.stringify({ shapes: unique.size, poses }));
});

test('16.1 | charge, fuse, cooldown and interruption gate the outlined ! and contracting reticle', () => {
  const e = new Enemy('STONE_TURRET', 5, 2);
  e.charge = 1;
  const start = warningRadius(8, warningFraction(e));
  assert.ok(glyph(render(e)));
  e.charge = 47;
  assert.ok(warningRadius(8, warningFraction(e)) < start);
  e.timer = 5;
  assert.equal(glyph(render(e)), false);
  e.timer = 0; e.stains.stunTicks = 4;
  assert.equal(glyph(render(e)), false);
  e.stains.stunTicks = 0; e.charge = 0;
  assert.equal(glyph(render(e)), false);
  const beetle = new Enemy('POWDER_BEETLE', 3, 2);
  beetle.fuse = 44;
  assert.equal(glyph(render(beetle)), false);
  beetle.fuse = 42;
  assert.ok(glyph(render(beetle)));
  beetle.fuse = -1;
  assert.equal(glyph(render(beetle)), false);
});

test('16.1 | two presented pure-white frames even at frozen simulation tick; dormant corpse has no signal', () => {
  const e = new Enemy('MASON_GOLEM', 20, 20);
  const original = render(e);
  e.hurt(2, '踢击');
  assert.ok(pure(render(e)));
  assert.ok(pure(render(e)));
  assert.deepEqual(render(e), original);
  assert.ok(e.flash > 0);
  e.hp = 0; e.charge = 27;
  assert.equal(render(e).length, 0);
  assert.ok(render(e, 7, true).length);
  assert.equal(glyph(render(e, 7, true)), false);
});

test('16.1 | all four elite glyph geometries, both animated bosses, shell exposure and feedback', () => {
  const shapes = new Set();
  for (let x = 0; x < 4; x++) {
    const e = new Enemy('OIL_SLIME', x, 0, true);
    shapes.add(JSON.stringify(render(e).map(v => v.slice(1))));
  }
  assert.equal(shapes.size, 4);
  for (const physical of [true, false]) {
    const actor = { hp: 640, shellHp: physical ? 3 : 300, telegraphTicks: 0, phase: 1, overloadTicks: 0 };
    const draw = t => capture(c => drawBossBody(c, actor, t, physical));
    const start = draw(0);
    assert.notDeepEqual(start, draw(16));
    assert.equal(glyph(start), false);
    actor.telegraphTicks = 42;
    assert.ok(glyph(draw(1)));
    actor.telegraphTicks = 0;
    actor.shellHp = 0; actor.phase = 3;
    assert.ok(pure(draw(1)));
    assert.ok(pure(draw(1)));
    assert.notDeepEqual(draw(0), start);
    assert.ok(!pure(draw(0)));
  }
});
