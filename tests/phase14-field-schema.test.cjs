const assert = require('node:assert/strict');
const { test } = require('node:test');
const m = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { packFieldSections, readFieldSections, FIELD_DIRECTORY, FIELD_SECTION } =
  require('../.test-build/sim-core/FieldSnapshotDirectory');
const { encodeSnapshot, decodeSnapshot } = require('../.test-build/sim-core/SnapshotCodec');

test('stable legacy prefix and complete typed electromagnetic property rows', () => {
  const legacy = [
    'AIR STONE SAND WATER WOOD OIL LAVA ACID GUNPOWDER METAL FIRE SMOKE STEAM ACID_GAS SPARK',
    'OBSIDIAN GLASS ROCK ICE CRYSTAL CRYO_GEL THERMITE STICKY_TAR ETHER MUD PRISM_CRYSTAL ASH',
    'CHARCOAL HYDROGEN CARBON_DIOXIDE COLD_NITROGEN MOLTEN_GLASS CERAMIC MOLTEN_METAL SODIUM',
    'QUICKLIME ALKALI WHITE_PHOSPHORUS DRY_ICE MERCURY SOLDER WAX AEROGEL CARBON_BLACK',
    'MOLTEN_SOLDER MOLTEN_WAX WAX_VAPOR SALTWATER WHITE_FUME',
  ].join(' ').split(' ');
  assert.deepEqual(m.properties.slice(0, 49).map(p => p.symbol), legacy);
  assert.deepEqual(m.properties.slice(49).map(p => p.symbol), ['MAGNET', 'VOLTAGE_SRC', 'AC_COIL',
    'GROUND', 'GRAPHITE', 'COPPER']);
  for (const [id, p] of m.properties.entries()) {
    assert.equal(p.id, id);
    assert.ok(Number.isFinite(p.sigma) && p.sigma >= 0);
    assert.ok(Number.isFinite(p.chiM) && p.chiM >= 0);
    assert.ok(Object.isFrozen(p.remanence));
    assert.equal(p.remanence.length, 3);
    assert.ok(p.remanence.every(Number.isFinite));
    assert.equal(p.electrodePotential === null, p.z === 0);
    assert.equal(Number.isFinite(p.decompositionVoltage), p.electrolyteClass !== 'NONE');
  }
  for (const id of [m.AIR, m.WOOD, m.OIL, m.STONE, m.GLASS, m.AEROGEL]) assert.equal(m.properties[id].sigma, 0);
  assert.equal(m.BRINE, m.SALTWATER);
  assert.equal(m.IRON, m.METAL);
  assert.ok(m.properties[m.COPPER].electrodePotential > m.properties[m.IRON].electrodePotential);
  assert.equal(m.properties[m.VOLTAGE_SRC].fieldSource, 'VOLTAGE');
  assert.equal(m.properties[m.AC_COIL].fieldSource, 'AC_COIL');
  assert.equal(m.properties[m.GROUND].fieldSource, 'GROUND');
});

test('PHS3 round-trips appended materials; field directory fails closed on malformed or unclaimed data', async () => {
  const sim = new SimulationEngine(24, 20), structures = new GameStructures(sim);
  sim.world.set(8, 8, m.MAGNET);
  const bytes = await saveCheckpoint(sim, structures);
  const restored = await loadCheckpoint(bytes);
  assert.equal(restored.sim.world.mat[8 * 24 + 8], m.MAGNET);
  assert.deepEqual(await saveCheckpoint(restored.sim, restored.structures), bytes);
  const parsed = await decodeSnapshot(bytes, { materialVersion: 1, requiredIds: [FIELD_DIRECTORY] });
  const base = parsed.sections.filter(s => s.id < FIELD_DIRECTORY);
  const p = { id: FIELD_SECTION.ELECTRIC, version: 1, bytes: Uint8Array.of(6) };
  const blocks = packFieldSections([p]);
  assert.deepEqual(readFieldSections(blocks), [p]);
  assert.throws(() => packFieldSections([p, p]), /field directory/);
  assert.throws(() => readFieldSections(blocks.slice(0, 1)), /field directory/);
  assert.throws(() => readFieldSections([blocks[0], { ...blocks[1], bytes: Uint8Array.of(0, 1) }]), /directory/);
  await assert.rejects(loadCheckpoint(await encodeSnapshot({ ...parsed, sections: [...base, ...blocks] })),
    /malformed coupled electromagnetic state/);
  assert.deepEqual(await saveCheckpoint(sim, structures), bytes);
});
