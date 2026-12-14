import type { WandSlot } from '../gameplay/WandCatalog';
import { wandHazard } from '../gameplay/WandSafety';

const notes = {
  dig: '开掘危险 · 按住 0.2 秒切削，轻点仅预热',
  blast: '爆燃危险 · 注意身边的可燃物',
  breach: '破岩危险 · 注意承重结构',
  '': '',
};

// Gear can be replaced or infused in place without selecting a different slot.
export function updateWandWarning(button: HTMLButtonElement, slot: WandSlot, index: number, touch = false) {
  const hazard = wandHazard(slot);
  if (button.dataset.hazard === hazard && button.dataset.wandName === slot.name) return;
  button.dataset.hazard = hazard;
  button.dataset.wandName = slot.name;
  const name = index + 1 + ' ' + slot.name;
  button.textContent = touch ? (index + 1) + '·' + (hazard === 'dig' ? '开掘' : slot.name.slice(0, 3)) : name;
  button.setAttribute('aria-label', hazard ? name + '，' + notes[hazard] : name);
}
