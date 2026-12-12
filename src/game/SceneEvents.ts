import type { SimulationEngine } from '../core/SimulationEngine';
import { get } from '../ui/HUD';
/** Totals count simulation events, not rendered frames; reset only when a new experiment loads. */
export function createSceneEvents(current: () => SimulationEngine) {
  const events = get('events');
  const totals = { burning: 0, blast: 0, vapor: 0, condense: 0, acid: 0, sparks: 0 };
  function eventText() {
    const sim = current();
    events.textContent =
      '燃烧 ' +
      totals.burning +
      ' · 爆燃 ' +
      totals.blast +
      ' · 汽化 ' +
      totals.vapor +
      ' · 冷凝 ' +
      totals.condense +
      ' · 酸蚀 ' +
      totals.acid +
      ' · 电弧 ' +
      totals.sparks +
      ' · 碎屑 ' +
      sim.particles.count +
      ' · 落地 ' +
      sim.particles.landed;
  }
  function clearTotals() {
    totals.burning =
      totals.blast =
      totals.vapor =
      totals.condense =
      totals.acid =
      totals.sparks =
        0;
    eventText();
  }

  function sample() {
    const e = current().frameEvents;
    totals.burning += e.burningCount;
    totals.blast += e.explosionCount;
    totals.vapor += e.vaporizeCount;
    totals.condense += e.condenseCount;
    totals.acid += e.acidDissolveCount;
    totals.sparks += e.sparkCount;
  }
  return { eventText, clearTotals, sample };
}
export type SceneEvents = ReturnType<typeof createSceneEvents>;
