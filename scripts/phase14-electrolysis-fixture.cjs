const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const { setElectrochemistry } = require('../.test-build/physics/FaradaicChemistry');
const M = require('../.test-build/core/materials');

function cell(volts, liquid = M.WATER, coil = false) {
  const sim = new SimulationEngine(40, 30), w = sim.world, structures = new GameStructures(sim);
  const em = setElectromagnetism(w, true), faradaic = setElectrochemistry(w, true);
  for (let x = 5; x <= 25; x++) w.set(x, 20, M.STONE);
  for (let y = 9; y < 20; y++) { w.set(5, y, M.GRAPHITE); w.set(25, y, M.GRAPHITE); }
  w.set(5, 9, M.VOLTAGE_SRC);
  w.set(25, 9, M.GROUND);
  em.electric.setVoltage(5, 9, volts);
  for (let y = 13; y < 20; y++) for (let x = 6; x < 25; x++) w.set(x, y, liquid);
  if (coil) {
    for (let y = 4; y < 8; y++) for (let x = 11; x < 19; x++) {
      w.set(x, y, M.AC_COIL);
      w.set(x, y + 20, M.METAL);
    }
    em.magnetic.coilPeriod = 6;
    em.magnetic.coilAmplitude = 4;
  }
  sim.atmosphere.oxygen.fill(.35);
  sim.dirty.curr.rect(0, 0, 39, 29);
  return { sim, w, structures, em, faradaic };
}

function galvanicCell(material, cut = false) {
  const sim = new SimulationEngine(48, 32), w = sim.world, structures = new GameStructures(sim);
  const em = setElectromagnetism(w, true), faradaic = setElectrochemistry(w, true);
  for (let x = 4; x <= 20; x++) {
    if (x > 4 && x < 20 && (!cut || x !== 12)) w.set(x, 5, M.GRAPHITE);
    w.set(x, 18, M.STONE);
  }
  for (let y = 6; y <= 17; y++) {
    w.set(5, y, material); w.set(19, y, M.COPPER); w.set(4, y, M.STONE); w.set(20, y, M.STONE);
  }
  for (let y = 12; y <= 17; y++) for (let x = 6; x <= 18; x++) w.set(x, y, M.BRINE);
  sim.dirty.curr.rect(0, 0, 47, 31);
  return { sim, w, structures, em, faradaic };
}

module.exports = { cell, galvanicCell };
