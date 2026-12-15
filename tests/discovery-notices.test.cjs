const { test } = require('node:test');
const a = require('node:assert/strict');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { Compendium } = require('../.test-build/progression/Compendium');
const { bindDiscoveries, emitDiscovery, creditInteraction } = require('../.test-build/progression/DiscoverySignals');
const { DiscoveryNotices, NOTICE_LIFETIME_MS } = require('../.test-build/progression/DiscoveryNotices');

const storage = () => {
  const kv = new Map();
  return { getItem: k => kv.get(k) ?? null, setItem: (k, v) => kv.set(k, v) };
};

function session() {
  const w = new GridWorld(240, 80), q = w.observations, seen = [];
  const near = (x, y) => Math.hypot(20 - x, 20 - y) <= 56;
  bindDiscoveries(w, id => seen.push(id), near);
  q.beginChemistry(1);
  return { w, q, seen, cell: (x, y = 20) => y * w.width + x };
}

test('U2: local reaction needs three distinct adjacent samples in one short window', () => {
  const { q, seen, cell } = session();
  for (let x = 114; x < 124; x++) q.event('quench', cell(x));
  for (let i = 0; i < 60; i++) q.event('quench', cell(14 + i % 2));
  q.beginChemistry(60);
  q.event('quench', cell(16));
  q.event('quench', cell(17));
  a.deepEqual(seen, [], 'far contacts, polling two cells, and stale third contact must not prime the gate');
  q.event('quench', cell(18));
  a.deepEqual(seen, ['T04']);
  q.event('condensation', cell(20));
  q.event('condensation', cell(21));
  q.resetChemistry();
  q.beginChemistry(1);
  q.event('condensation', cell(22));
  a.deepEqual(seen, ['T04'], 'a fresh floor must not inherit a partial cluster');
});

test('U2: real impact credit reaches a distant reaction but expires; other remote sources remain silent', () => {
  const { w, q, seen, cell } = session();
  creditInteraction(w, 190, 20);
  for (let i = 0; i < 3; i++) q.event('condensation', cell(191 + i));
  a.deepEqual(seen, ['T09']);
  a.equal(emitDiscovery(w, 'F07', 125, 20), false);
  q.beginChemistry(122);
  q.event('backdraft', cell(190));
  q.event('backdraft');
  a.deepEqual(seen, ['T09']);
  q.event('backdraft', cell(13));
  a.equal(emitDiscovery(w, 'L01'), true, 'a successful player beam split is an explicit event');
  a.deepEqual(seen, ['T09', 'F02', 'L01']);
});

test('U2: bulk and timing thresholds only count observed cells, not the world-wide chemical totals', () => {
  const { q, seen, cell } = session();
  for (let i = 1; i <= 29; i++) q.etched(i, cell(100 + i));
  q.etched(30, cell(10));
  a.equal(seen.length, 0);
  for (let i = 1; i <= 29; i++) q.etched(30 + i, cell(10 + i));
  a.deepEqual(seen, ['F09']);
  for (let i = 0; i < 79; i++) q.event('oilIgnited', cell(120 + i));
  q.event('oilIgnited', cell(20));
  a.deepEqual(seen, ['F09']);
  for (let i = 1; i < 80; i++) q.event('oilIgnited', cell(20 + i % 10, 20 + Math.floor(i / 10)));
  a.deepEqual(seen, ['F09', 'F08']);
});

test('U2: only fresh, distinct nearby cells count towards a bulk unlock', () => {
  const { q, seen, cell } = session();
  for (let i = 0; i < 80; i++) {
    q.event('oilIgnited', cell(20 + i % 2));
    q.etched(i, cell(30 + i % 2));
  }
  a.deepEqual(seen, []);
  for (let i = 0; i < 29; i++) q.etched(80 + i, cell(5 + i));
  a.deepEqual(seen, []);
  q.beginChemistry(121);
  q.etched(110, cell(34));
  a.deepEqual(seen, [], '119 ticks would be valid; age 120 is no longer the same reaction');
  for (let i = 0; i < 29; i++) q.etched(111 + i, cell(5 + i));
  a.deepEqual(seen, ['F09']);
  q.etched(140, cell(35));
  a.deepEqual(seen, ['F09']);
});

test('U2: one banner every 10 s, silent permanent unlocks and a single unread marker, no replay on reload', () => {
  const disk = storage(), shown = [];
  let shelf = new DiscoveryNotices(disk), book = new Compendium(disk), now = 1000;
  const listen = entry => { if (shelf.offer(now)) shown.push(entry.name); };
  book.subscribe(listen);
  a.equal(NOTICE_LIFETIME_MS, 2200);
  book.record('T01', 'SANDBOX');
  book.record('F07', 'ROGUELIKE');
  now += 9999;
  book.record('T09', 'ROGUELIKE');
  a.equal(book.count, 3);
  a.deepEqual(shown, ['隔墙传热']);
  shelf = new DiscoveryNotices(disk);
  book = new Compendium(disk);
  book.subscribe(listen);
  a.equal(shelf.unread, true);
  a.equal(book.record('T09', 'ROGUELIKE'), false);
  book.record('D09', 'ROGUELIKE');
  a.equal(book.bossDefeated, true);
  a.equal(shown.length, 1);
  now++;
  book.record('L01', 'SANDBOX');
  a.deepEqual(shown, ['隔墙传热', '棱镜三裂']);
  shelf.acknowledge();
  a.equal(new DiscoveryNotices(disk).unread, false);
  now += 20_000;
  a.equal(book.record('T01', 'ROGUELIKE'), false);
  a.equal(shown.length, 2);
});

test('U2: wall-clock rollback cannot replace a visible banner or bypass cooldown on reload', () => {
  const disk = storage(), notices = new DiscoveryNotices(disk);
  a.equal(notices.offer(22_500), true);
  a.equal(notices.offer(1000, false), false);
  const reload = new DiscoveryNotices(disk);
  a.equal(reload.unread, true);
  a.equal(reload.offer(10_999), false);
  a.equal(reload.offer(11_000), true);
});
