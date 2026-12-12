import { SODIUM, QUICKLIME, ALKALI, WHITE_PHOSPHORUS, DRY_ICE, MERCURY, SOLDER,
  WAX, AEROGEL, CARBON_BLACK, HYDROGEN, properties, cssColor } from '../core/materials';

/** Selectable stock materials; reaction intermediates stay available through the chemistry itself. */
export const labBrushes = { SODIUM, QUICKLIME, ALKALI, WHITE_PHOSPHORUS, DRY_ICE, MERCURY, SOLDER,
  WAX, AEROGEL, CARBON_BLACK, HYDROGEN };
export const labInks: [number, string][] = Object.values(labBrushes).map(id => [id, properties[id].nameZh]);

export function appendLabBrushButtons(box: Element | null) {
  if (!box) return;
  for (const [id, label] of labInks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.m = String(id);
    button.style.setProperty('--swatch', cssColor(id));
    button.setAttribute('aria-pressed', 'false');
    button.append(document.createElement('i'), label);
    box.append(button);
  }
}
