import { bindVisualPreferences } from '../ui/MotionPreference';
import { setTerrainStyle } from '../render/TerrainTexture';
import type { GameSession } from './GameSession';

/** Display-only preferences. No material, checkpoint, or collision state is modified. */
export function bindTerrainDisplay(session: GameSession, input: HTMLInputElement, redraw: () => void) {
  try { input.checked = localStorage.getItem('cinder.terrainPatterns') === '1'; } catch { /* optional */ }
  const install = () => {
    const active = session.isDungeon(), d = session.dungeon;
    setTerrainStyle(session.sim.world, active ? d.tower?.biomeId : undefined, active ? d.run.seed : '', input.checked);
  };
  input.onchange = () => {
    try { localStorage.setItem('cinder.terrainPatterns', input.checked ? '1' : '0'); } catch { /* optional */ }
    install();
    redraw();
  };
  bindVisualPreferences(document, input);
  return install;
}
