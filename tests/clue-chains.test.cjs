const test = require('node:test');
const assert = require('node:assert/strict');
const { BIOME_IDS } = require('../.test-build/gameplay/Biomes');
const { EVIDENCE } = require('../.test-build/i18n/lore-zh');
const { allChains, chains, evidenceText } = require('../.test-build/lore/ClueChainRegistry');
const { CLUE_KEY, readClues, investigate, completedChains, clueMultiplier } =
  require('../.test-build/lore/ClueChainBonuses');
const { recordWitness, observeInvestigation, bindInvestigation } = require('../.test-build/lore/Investigation');

function storage(t) {
  const cache = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const value = { getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
  t.after(() => old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage);
  return cache;
}

test('C1 | all 96 original fragments appear exactly once and have English readings', () => {
  assert.equal(allChains.length, 24);
  assert.equal(new Set(allChains.map(c => c.id)).size, 24);
  for (const biome of BIOME_IDS) assert.equal(chains[biome].length, 4);
  const nodes = allChains.flatMap(c => c.nodes);
  assert.equal(nodes.length, 96);
  assert.deepEqual(nodes.sort(), Object.keys(EVIDENCE).sort());
  for (const key of nodes) {
    assert.match(evidenceText(key, false), /[\u4e00-\u9fff]/);
    assert.match(evidenceText(key, true), /[a-z]+/i);
  }
});

test('C1 | one witness per floor, restored cursors, local storage fallback and bounded affinity', t => {
  const cache = storage(t);
  for (const bad of ['{', 'null', '{"version":0,"counts":{"arch":4}}', '{"version":1,"counts":{"arch":8}}']) {
    cache.set(CLUE_KEY, bad);
    assert.deepEqual(readClues(), {});
  }
  const d = { run: { floor: 1, savedMiners: ['MINES'] }, enemies: {}, tower: { biomeId: 'MINES', vault: {} } };
  bindInvestigation(d);
  recordWitness(d, 'plaque', '1');
  recordWitness(d, 'plaque', '1');
  d.tower.vault.open = true;
  observeInvestigation(d);
  d.enemies.onPhysicalDeath('rock_shell_carrier');
  const cold = JSON.parse(JSON.stringify(d));
  bindInvestigation(cold);
  cold.enemies.onPhysicalDeath('rock_shell_carrier');
  observeInvestigation(cold);
  assert.deepEqual(readClues(), { arch: 1, lamps: 1, sling: 1, seam: 1 });
  assert.equal(cold.enemies.clueMultiplier('环境落石'), 1);
  for (let i = 0; i < 3; i++) cold.run.savedMiners.push('MINES');
  observeInvestigation(cold);
  assert.equal(cold.enemies.clueMultiplier('环境落石'), 1.1);
  assert.equal(completedChains(), 1);
  assert.equal(clueMultiplier(readClues(), 'FLOODED', '环境落石'), 1);
  const counts = readClues();
  for (const biome of BIOME_IDS) for (let i = 0; i < 20; i++) investigate(counts, biome, 'plaque');
  assert.equal(completedChains(), 24);
  assert.equal(clueMultiplier(readClues(), 'FLOODED', '电击'), 1.1);
  assert.equal(clueMultiplier(readClues(), 'FROZEN_VAULT', '火焰'), 1.1);
  assert.equal(clueMultiplier(readClues(), 'FROZEN_VAULT', 'irrelevant'), 1);
});
