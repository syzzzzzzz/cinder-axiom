import type { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';
import { DETACHED } from '../core/Acid';
import { CRACKED, FOUNDATION, markCrackedStone } from '../core/TerrainHardness';
import { exitApron, lobbyApron, LANDING_H } from './DungeonLandings';
import type { TowerLayout, TowerRect } from './TowerGen';

type Structure = Pick<TowerLayout, 'spawn' | 'exit'> &
  Partial<Pick<TowerLayout, 'cathedral' | 'secretWall' | 'grammar' | 'landmark' | 'biomeId' | 'weakPoints'>>;

/** Flag real support pixels, never the air, the entire room or an overlaid puzzle mechanic. */
export function reinforce(w: GridWorld, x: number, y: number, width: number, height: number) {
  for (let j = Math.max(0, y); j < Math.min(w.height, y + height); j++) {
    for (let k = Math.max(0, x); k < Math.min(w.width, x + width); k++) {
      const i = j * w.width + k, m = w.mat[i];
      if (m === M.STONE || m === M.OBSIDIAN || m === M.METAL || m === M.CRYSTAL || m === M.PRISM_CRYSTAL) {
        if (!(w.flags[i] & (CRACKED | DETACHED))) w.flags[i] |= FOUNDATION;
      }
    }
  }
}

export function reinforceDungeon(w: GridWorld, d: Structure, legacy = false) {
  if (legacy) for (const b of d.weakPoints ?? []) markCrackedStone(w, b.x, b.y, b.width, b.height);
  const secret = d.secretWall;
  if (secret) markCrackedStone(w, secret.x, secret.y, secret.width, secret.height);
  const room = d.grammar?.secretRoom;
  if (room && secret) {
    const x = secret.side < 0 ? room.x : room.x - 4;
    reinforce(w, x, room.y - 4, room.width + 4, 4);
    reinforce(w, x, room.y + room.height, room.width + 4, 4);
    reinforce(w, secret.side < 0 ? room.x + room.width : x, room.y, 4, room.height);
  }
  const landing = (r: TowerRect, foot: number) => {
    // Some catwalks end on wood or ice. Inlay just the bearing strip, never freeze live fuel in place.
    for (let y = foot; y < foot + 4; y++) for (let x = Math.max(0, r.x); x < Math.min(w.width, r.x + r.width); x++) {
      const m = w.mat[y * w.width + x];
      if (m !== M.WOOD && m !== M.ICE) continue;
      if (d.weakPoints?.some(b => x >= b.x && y >= b.y && x < b.x + b.width && y < b.y + b.height)) continue;
      // Preserve pre-upgrade material, temperature, holes and active reactions exactly.
      if (legacy) {
        const i = y * w.width + x;
        if (!(w.flags[i] & (M.BURNING | DETACHED))) w.flags[i] |= FOUNDATION;
      } else w.set(x, y, M.STONE);
    }
    reinforce(w, r.x, foot, r.width, 4);
  };
  landing(lobbyApron(d.spawn), d.spawn.y + LANDING_H);
  if (d.cathedral) {
    for (const p of Object.values(d.cathedral.portals)) landing(exitApron(p), p.y + p.height);
    reinforce(w, d.cathedral.station.x - 12, d.cathedral.station.y + 7, 24, 4);
  } else landing(exitApron(d.exit), d.exit.y + d.exit.height);
  if (d.biomeId === 'CRYSTAL_HALL' && d.grammar && d.landmark) {
    // Foot of the three-tier altar (.93 elevation), below the separate optical aisle.
    const r = d.landmark, base = r.y + Math.floor(r.height * .93);
    reinforce(w, r.x + (r.width >> 1) - 48, base - 3, 96, 6);
  }
}

/** The optional descent gets the same tiny, physically supported bearing strip as the main portal. */
export function reinforceEscape(w:GridWorld,portal:TowerRect){
  const a=exitApron(portal),foot=portal.y+portal.height;
  for(let y=foot;y<foot+4;y++)for(let x=a.x;x<a.x+a.width;x++){
    const m=w.mat[y*w.width+x];if(m===M.WOOD||m===M.ICE)w.set(x,y,M.STONE);
  }
  reinforce(w,a.x,foot,a.width,4);
}
