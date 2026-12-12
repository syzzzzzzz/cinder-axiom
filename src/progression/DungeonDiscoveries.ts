import { AIR, SOLID, phase } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { Player } from '../gameplay/Player';
import type { TowerLayout, TowerRect } from '../gameplay/TowerGen';
import { emitDiscovery } from './DiscoverySignals';

type Wall = TowerRect & { side: -1 | 1 };
export class DungeonDiscoveries {
  private previous?: { x: number; y: number };
  private crossed = false;
  private curse = 0;
  private secretFound = false;
  floor(keepHealth: boolean) {
    this.previous = undefined;
    this.crossed = this.secretFound = false;
    if (!keepHealth) this.curse = 0;
  }
  curseFromChest(p: Player) { this.curse = p.cursedVulnerable = 25*60; }
  // A reset, debug jump, death or manually shortened timer must not unlock survival.
  observe(w: GridWorld, p: Player, tower: TowerLayout | null) {
    if (this.curse > 0) {
      this.curse--;
      if (p.dead || p.cursedVulnerable !== this.curse) this.curse = 0;
      else if (!this.curse) emitDiscovery(w,'D04');
    }
    if (this.secretFound || !tower?.secretWall || (!tower.macro && !tower.grammar) || p.dead) return;
    const wall = tower.secretWall;
    const x = Math.floor(p.x + p.width/2), y = Math.floor(p.y), prev = this.previous;
    this.previous = { x,y };
    if (!prev || Math.hypot(x-prev.x,y-prev.y)>24) { this.crossed=false; return; }
    const midpoint = wall.x + 8, direction = -wall.side;
    if ((prev.x-midpoint)*direction <= 0 && (x-midpoint)*direction > 0) {
      this.crossed = y>=wall.y && y+p.height<=wall.y+wall.height && this.open(w,wall,y,p.height);
    }
    const r = tower.grammar?.secretRoom ?? tower.rooms[tower.macro!.secret];
    if (this.crossed && (x-midpoint)*direction < 0) this.crossed=false;
    if (this.crossed && r && x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height) {
      this.secretFound=true;
      emitDiscovery(w,'D03');
    }
  }
  private open(w: GridWorld, wall: Wall, y: number, height: number) {
    for (let j=y;j<y+height;j++) for (let i=wall.x;i<wall.x+wall.width;i++) {
      const m=w.mat[j*w.width+i];
      if (m!==AIR && phase[m]===SOLID) return false;
    }
    return true;
  }
}
