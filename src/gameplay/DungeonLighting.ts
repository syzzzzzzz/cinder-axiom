import { BIOMES } from './Biomes';
import type { LightField } from '../render/LightField';
import type { DungeonLab } from './DungeonLab';
import type { DungeonFixtures } from './DungeonFixtures';
import { activeMarket } from './HolyMarket';

export function lightDungeon(
  d: DungeonLab, field: LightField, fixtures: DungeonFixtures, opened: ReadonlySet<number>,
) {
  const firstLight = d.run.floor === 1 && !d.run.mutatorIds.includes('PERPETUAL_DARKNESS');
  d.wizard.light(field, false, firstLight);
  if (activeMarket(d)) for (const x of [55, 154, 227, 310, 380]) field.emit(x, 184, 207, 147, 82);
  for (const q of d.run.expedition.events) {
    if (q.state === 'active' || q.state === 'shop') field.emit(q.x, q.y - 10, 43, 112, 113);
  }
  if(d.tower?.plaque)field.emit(d.tower.plaque.x,d.tower.plaque.y,45,26,9);
  d.contraptions?.light(field);
  d.biomeContraptions?.light(field);
  fixtures.light(field, d.sim.ticks, d.run.mutatorIds.includes('PERPETUAL_DARKNESS'));
  d.enemies.forEachGlow((x, y, r, g, b) => field.emit(x, y, r, g, b));
  if (d.boss) { d.boss.light(field); return; }
  const e = d.layout.exit,
    x = (e.x + e.width / 2) | 0,
    y = (e.y + e.height / 2) | 0,
    final = d.run.floor === 4;
  field.emit(x, y, final ? 255 : 109, final ? 185 : 66, final ? 48 : 238);
  field.emit(x - 2, y + 3, final ? 235 : 77, final ? 141 : 62, final ? 39 : 225);
  field.emit(x + 2, y - 3, final ? 255 : 106, final ? 206 : 64, final ? 67 : 224);
  const alt=d.tower?.escapeTrail?.portal;
  if(alt)field.emit(alt.x+alt.width/2,alt.y+alt.height/2,164,92,225);
  d.tower?.chests?.forEach((q, i) => {
    if (!opened.has(i)) field.emit(q.x, q.y, 212, 146, 57);
  });
}

export function ambientDungeon(d: DungeonLab) {
    if (d.run.mutatorIds.includes('PERPETUAL_DARKNESS')) return .04;
    if (d.run.expedition.hybrid?.effects.includes('HYPOXIC_POCKETS')) {
      const p = d.wizard.player;
      if (d.sim.atmosphere.oxygenAt(p.x+3,p.y+3) < .2) return .055;
    }
    const base = d.tower ? BIOMES[d.tower.biomeId].ambient : .29;
    return d.run.floor === 1 ? Math.max(.31, base + .035) : base;
  }
