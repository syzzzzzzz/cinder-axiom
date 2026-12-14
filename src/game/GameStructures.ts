import type { SimulationEngine } from '../core/SimulationEngine';
import type { GridWorld } from '../core/GridWorld';
import type { Enemy } from '../gameplay/EnemyBody';
import type { Player } from '../gameplay/Player';
import { emitDiscovery } from '../progression/DiscoverySignals';
import { BODY_CAP, HARD_RIGID_STRIKE, RigidBodySystem, type FractureOrigin } from '../physics/RigidBody2D';
import { isStructuralMaterial, StructuralIntegrity } from '../physics/StructuralIntegrity';

import { StructureContactIndex } from './StructureContactIndex';

export type StructureSound = 'stress'|'collapse'|'splash';
const noEnemies: readonly Enemy[]=[];
/** Own scene-scoped structural systems without putting them into puzzle and benchmark worlds. */
export class GameStructures {
  private world?: GridWorld;
  private rigid?: RigidBodySystem;
  private rigidBudget=BODY_CAP;
  setRigidBudget(value:number){
    this.rigidBudget=value;
    this.rigid?.setBudget(value);
  }
  private integrity?: StructuralIntegrity;
  private collect = false;
  private player?: Player;
  private readonly playerHits=new Int32Array(128);
  private readonly contacts=new StructureContactIndex();
  private hitTick=0;
  onSound?: (kind:StructureSound,x:number,y:number,strength:number)=>void;
  private readonly sound=(kind:StructureSound,x:number,y:number,strength:number)=>{
    this.sim.world.observations.structure(kind,x,y,strength);
    this.onSound?.(kind,x,y,strength);
  };
  private readonly discoverCutImpact=(x:number,y:number)=>emitDiscovery(this.sim.world,'D12',x,y);
  private readonly warn=(x:number,y:number,pixels:number)=>{
    this.sound('stress',x,y,Math.min(1,Math.sqrt(pixels/300)));
  };
  private readonly cut = (x:number,y:number,previous:number,next:number) => {
    if(!this.collect)return;
    if(isStructuralMaterial(previous) && !isStructuralMaterial(next))this.integrity?.cut(x,y);
    else if(!isStructuralMaterial(previous) && isStructuralMaterial(next))this.integrity?.edit(x,y);
  };
  constructor(private readonly sim: SimulationEngine) {}
  bind(enabled: boolean, reset = false) {
    const {world,dirty,particles}=this.sim;
    if (this.world!==world || reset) {
      if(this.world?.onStructureCut===this.cut) this.world.onStructureCut=undefined;
      this.world=world; this.rigid=undefined; this.integrity=undefined;
    }
    this.collect=enabled;
    this.sim.explosions.rigid=undefined;
    if (!enabled && !this.rigid) return;
    if (!this.rigid) {
      this.rigid=new RigidBodySystem(world,dirty);
      this.rigid.setBudget(this.rigidBudget);
      this.rigid.onCutPoolImpact=this.discoverCutImpact;
      this.integrity=new StructuralIntegrity(world,this.rigid,particles);
      this.integrity.onWarning=this.warn;
    }
    this.sim.explosions.rigid=enabled?this.rigid:undefined;
    world.onStructureCut=enabled ? this.cut : undefined;
  }
  bindContactPlayer(player: Player | undefined) { this.player = player; }
  get bodies() { return this.rigid; }
  get support() { return this.integrity; }
  step(player?:Player,enemies=noEnemies) {
    if(!this.rigid || !this.integrity) return;
    const before=this.rigid.count;
    if(this.collect) this.integrity.step(this.sim.ticks);
    this.player=player;
    this.hitTick++;
    if(this.rigid.count) {
      this.contacts.prepare(enemies,this.sim.world.width,this.sim.world.height);
      this.rigid.step(this.sim.airflow,this.contact,this.sound);
    }
    if(before||this.rigid.count) this.sim.changed=true;
  }
  private readonly contact=(x:number,y:number,speed:number,_material:number,_id:number,
    origin:FractureOrigin,slot:number)=>{
    const t=this.hitTick, p=this.player;
    if(p && !p.dead && this.playerHits[slot]!==t && x+1>p.x && y+1>p.y &&
      x<p.x+p.width && y<p.y+p.height) {
      this.playerHits[slot]=t;
      if(p.hurt(Math.min(54,Math.round(speed*7)),origin==='collapse'?'结构坍塌':'刚体砸击')) {
        p.shove((x<p.x+p.width/2?1:-1)*Math.min(3,speed*0.5),-1);
        if(origin==='cut' && speed>=HARD_RIGID_STRIKE)this.discoverCutImpact(x,y);
      }
    }
    if(this.contacts.strike(x,y,speed,slot,t,origin) && (origin==='collapse'||speed>=HARD_RIGID_STRIKE))
      emitDiscovery(this.sim.world,origin==='collapse'?'D11':'D12',x,y);
  };
  snapshot() {
    return {
      enabled:this.collect,dynamicBodies:this.rigid?.count??0,
      stressWarnings:this.integrity?.warningCount??0,collapsedComponents:this.integrity?.collapseCount??0,
      reRasterizedBodies:this.rigid?.settled??0,spalledPixels:this.integrity?.debrisCount??0,
    };
  }
}
