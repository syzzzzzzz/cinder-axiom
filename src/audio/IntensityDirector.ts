export interface SceneThreat {
  combat?:number; enemyCount?:number; nearestEnemy?:number; chaos?:number;
  bossPhase?:number; intensity?:number|null; paused?:boolean; rest?:boolean;
}
const clip=(v:number)=>Math.min(1,Math.max(0,Number.isFinite(v)?v:0));
export const intensityLayer=(v:number)=>v>=0.85?3:v>=0.55?2:v>=0.25?1:0;
export class IntensityDirector {
  value=0;
  private impulse=0;
  private remaining=0;
  get layer(){return intensityLayer(this.value);}
  impact(strength=1) {
    const incoming=clip(strength), residual=this.impulse*this.remaining/3;
    if(incoming<=residual)return;
    this.impulse=incoming;this.remaining=3;
  }
  reset(){this.value=this.impulse=this.remaining=0;}
  update(dtSeconds:number, s:SceneThreat) {
    const dt=Math.max(0,Math.min(5,Number.isFinite(dtSeconds)?dtSeconds:0));
    this.remaining=Math.max(0,this.remaining-dt);
    const close=s.nearestEnemy===undefined ? 0 : clip(1-s.nearestEnemy/220);
    const density=clip((s.enemyCount||0)/5);
    const phase=s.bossPhase||0;
    const boss=phase>=3?1:phase===2?0.90:phase===1?0.72:0;
    const combat=clip(Math.max(s.combat||0,density*0.72+close*0.28));
    const impulse=this.remaining/3*this.impulse;
    const target=s.rest || s.paused ? 0 : clip(Math.max(boss,combat+0.34*impulse+0.18*clip(s.chaos||0)));
    if (typeof s.intensity==='number' && Number.isFinite(s.intensity)) this.value=clip(s.intensity);
    else this.value+=(target-this.value)*(1-Math.exp(-dt/(target>this.value?0.36:1.15)));
    return this.value;
  }
}
