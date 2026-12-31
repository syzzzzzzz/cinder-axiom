import type { GridWorld } from '../core/GridWorld';
import { AIR, SOLID, SPARK, phase } from '../core/materials';
import { brushes, ink } from './DungeonBackdrop';
import type { TowerLayout } from './TowerGen';

type Point = { x: number; y: number };
const brass = ink([140, 93, 52]), soot = ink([32, 28, 37]);

/** Amber caged lamps, not open flames. Use the validated walk and real destructible anchors;
 * the metalwork lives in the background and can never block a shot or ignite the practice cask. */
export function layTrail(w: GridWorld, d: TowerLayout, path: readonly Point[],alternate=false) {
  const { line, rect } = brushes(w);
  const lamps:Point[]=alternate?d.fixtures.filter(q=>q.kind==='waylight'):[];
  function lamp(cx: number, foot: number, altar = false) {
    for (const dx of [0, -7, 7, -14, 14]) {
      const x = Math.round(cx) + dx;
      for (const height of [23, 17, 12]) {
        const y = Math.round(foot) - height;
        if (lamps.some(q => Math.hypot(q.x - x, q.y - y) < 44)) return;
        if (x < 5 || x + 5 >= w.width || y < 6 || y + 4 >= w.height) continue;
        let free = true;
        for (let j = -5; j <= 2; j++) for (let i = -3; i <= 3; i++) {
          if (w.mat[(y+j)*w.width + x+i] !== AIR) free = false;
        }
        if (!free) continue;
        let ax = x, ay = y;
        for (let r = 4; r < 114; r++) {
          const hard = (a: number, b: number) => {
            if (a < 1 || b < 1 || a >= w.width || b >= w.height) return false;
            const m = w.mat[b*w.width+a];
            return m !== AIR && m !== SPARK && phase[m] === SOLID;
          };
          if (hard(x, y-r)) { ay = y-r; break; }
          if (hard(x, y+r)) { ay = y+r; break; }
          if (hard(x-r, y)) { ax = x-r; break; }
          if (hard(x+r, y)) { ax = x+r; break; }
        }
        if (ax === x && ay === y) continue;
        line(ax,ay,x,y,soot);
        if (ay > y) line(ax-1,ay,x-1,y,brass);
        rect(x-3,y-5,7,1,brass);
        rect(x-3,y+1,7,2,brass);
        if (altar) for (const side of [-1, 1]) {
          line(x,y-11,x+side*9,y-2,brass);
          line(x+side*9,y-2,x,y+7,brass);
          rect(x+side*6-1,y+4,3,6,soot);
          rect(x+side*6-1,y+4,3,1,brass);
          rect(x-11,y+10,23,2,brass);
        }
        d.fixtures.push({ kind: 'waylight', x, y, anchorX: ax, anchorY: ay, material: w.mat[ay*w.width+ax],
          phase:x%360,altar,branch:alternate });
        lamps.push({ x, y });
        return;
      }
    }
  }
  if (!alternate&&d.encounters) {
    for (const [i, e] of d.encounters.entries()) lamp(e.x, e.y+6, i === 1);
    lamp(d.spawn.x+50*(d.openingDirection??1),d.spawn.y+12);
  }
  if(!alternate)lamp(d.exit.x+(d.exit.width>>1),d.exit.y+d.exit.height);
  for (let n = 1; n < path.length; n++) {
    const a = path[n-1], b = path[n];
    const steps = Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/(alternate?80:58));
    for (let k = 1; k <= steps; k++) lamp(a.x+(b.x-a.x)*k/steps, a.y+(b.y-a.y)*k/steps);
  }
}
