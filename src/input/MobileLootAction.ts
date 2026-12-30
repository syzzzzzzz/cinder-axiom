import type { DungeonLab } from '../gameplay/DungeonLab';
import type { GroundGear } from '../gameplay/GroundGear';
import { ALL_PARTS } from '../gameplay/ModularWeapons';
import { ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { SPELL_METADATA } from '../gameplay/SpellMetadata';
import { lootSlot } from '../gameplay/WandBelt';
import type { WandSlot } from '../gameplay/WandCatalog';
import { line } from '../i18n/Expedition';
import { term } from '../i18n/messages';

// Presentation identity, not coordinates, the current nearest index, or an extra PHS3 field.
// A drop may fall or the collection may reorder; a cloned/replaced drop is a different offer.
const ids = new WeakMap<GroundGear, string>();
let serial = 0;
function idFor(gear: GroundGear) {
  let id = ids.get(gear);
  if (!id) { id = 'drop-' + ++serial; ids.set(gear, id); }
  return id;
}

export type LootAction = {
  kind: 'gear'; label: string; x: number; y: number; id: string;
  gear: GroundGear; slot: number; displaced?: WandSlot;
};

function itemName(q: GroundGear) {
  if (q.part) return term(ALL_PARTS[q.part].name);
  if (q.wand) return term(q.wand.name);
  if (q.bottle) return term(ELEMENT_NAMES[q.bottle]) + line('瓶', ' flask');
  return q.spell ? term(SPELL_METADATA[q.spell].name) + line('卷轴', ' scroll') : line('遗物', 'Relic');
}

export function lootAction(d: DungeonLab, gear: GroundGear): LootAction {
  const slot = gear.wand ? lootSlot(d.wizard.wands) : -1, displaced = d.wizard.wands.slots[slot];
  const dest = !gear.wand ? '' : slot < 0 ? line('无可换槽位', 'No free slot') :
    displaced ? line('替换 ', 'Replace ') + (slot + 1) + ' · ' + term(displaced.name) :
      line('装入槽 ', 'Equip in ') + (slot + 1);
  const cost = gear.price ? ' ' + gear.price + '◆' : '';
  const label = (gear.price ? line('购 ', 'Buy ') : line('取 ', 'Take ')) + itemName(gear) + cost;
  return { kind: 'gear', gear, id: idFor(gear), x: gear.x, y: gear.y, slot, displaced,
    label: label + (dest ? '\n' + dest : '') };
}

export function collectShownLoot(d: DungeonLab, shown: LootAction, live: LootAction) {
  if (shown.gear !== live.gear || shown.slot !== live.slot || shown.displaced !== live.displaced) return false;
  return d.gear.collect(shown.gear);
}
