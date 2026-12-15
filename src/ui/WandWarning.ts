import { rigLabel } from '../i18n/rig';
import { t } from '../i18n/messages';
import type { WandSlot } from '../gameplay/WandCatalog';
import { readyRig } from '../gameplay/ModularWeapons';
import { wandHazard } from '../gameplay/WandSafety';
import { wandColor, wandLabel } from '../gameplay/WandBelt';

const notes = {
  dig: t('开掘危险 · 按住 0.2 秒切削，轻点仅预热'),
  blast: t('爆燃危险 · 注意身边的可燃物'),
  breach: t('破岩危险 · 注意承重结构'),
  '': '',
};

// Both the phone and desktop belts must notice an in-place reforge or a pickup without reselecting.
export function updateWandWarning(button: HTMLButtonElement, slot: WandSlot | undefined, index: number, touch = false) {
  const hazard = slot ? wandHazard(slot) : '';
  const label = slot ? rigLabel(slot.rig, wandLabel(slot)) : t('空槽');
  const name = slot?.name ?? '';
  if (button.dataset.hazard === hazard && button.dataset.wandName === name && button.dataset.label === label) return;
  button.dataset.hazard = hazard;
  button.dataset.wandName = name;
  button.dataset.label = label;
  button.disabled = !slot || !!slot.rig && !readyRig(slot.rig);
  button.style.setProperty('--wand-ink', slot ? wandColor(slot) : '#9eabc0');
  const prefix = (index + 1) + ' ';
  const full = prefix + label;
  button.setAttribute('aria-label', hazard ? full + '，' + notes[hazard] : full);
  if (touch) {
    button.textContent = prefix + label.replace(' · ', '\n');
    return;
  }
  button.textContent = full;
  if (slot) {
    const icon = document.createElement('i');
    icon.className = 'wand-mark';
    icon.setAttribute('aria-hidden', 'true');
    button.prepend(icon);
  }
}
