import type { ReservedInfusion } from './AlchemyAnvil';
import type { RoleTicket } from './ArchetypeSpells';
import type { Amp } from './WandChains';
import type { SpellTarget, Projectile, Modifier } from './WandCatalog';
import { noteProjectileAllocations } from './ProjectileAllocations';
export interface Shot {
  rig?: import('./ModularWeapons').Rig;
  aliquot?: number;
  aliquotMaterial?: number;
  rigPower?: number;
  venting?: boolean;
  affix?: import('./WandAffixes').WandAffix;
  infusion?: ReservedInfusion;
  role?:RoleTicket;
  sprayHits?: Set<SpellTarget>;
  rangeScale?: number;
  amp: Amp;
  pierced: Set<SpellTarget>;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dist: number;
  p: Projectile;
  m: Modifier;
}
export class ShotPool {
  private count = 0;
  private readonly free: Shot[] = [];
  take(): Shot | undefined {
    if (this.free.length) return this.free.pop();
    if (this.count >= 4096) return;
    this.count++;
    noteProjectileAllocations(2);
    return {x:0,y:0,vx:0,vy:0,dist:0,p:'SPARK_BOLT',m:'NONE',amp:'BALANCED',pierced:new Set()};
  }
  spraySet() {
    noteProjectileAllocations(1);
    return new Set<SpellTarget>();
  }
  release(shot: Shot) {
    shot.pierced.clear();
    shot.rig = undefined; shot.aliquot = 0; shot.venting = false;
    shot.aliquotMaterial = undefined; shot.rigPower = undefined;
    shot.infusion = undefined; shot.role = undefined; shot.sprayHits = undefined;
    this.free.push(shot);
  }
  clear(shots: Shot[]) {
    while (shots.length) this.release(shots.pop()!);
  }
}
