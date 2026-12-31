import { HitConfirmation, type ContactCue } from './HitConfirmation';
import { worldLabel } from '../ui/WorldLettering';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';

const N = 64, LIFE = 38;
const colors = ['#fff8e8', '#ffc05a', '#a4ff91', '#9cecff', '#ffe398'];
const worlds = new WeakMap<SimulationEngine, BattleMarks>();
type Bound = { sim: SimulationEngine; marks: BattleMarks; last: number; guard: boolean; mark: number; dot: boolean };
const actors = new WeakMap<Enemy,Bound>();
class BattleMarks {
  readonly x = new Float32Array(N);
  readonly y = new Float32Array(N);
  readonly labels = new Array<string>(N);
  readonly values = new Float32Array(N);
  readonly born = new Int32Array(N).fill(-LIFE - 1);
  readonly ink = new Uint8Array(N);
  cursor = 0;
  readonly impacts=new HitConfirmation();
  cue?: (kind:ContactCue,x:number,y:number)=>void;
  put(t: number, x: number, y: number, value: number, ink: number) {
    const k = this.cursor++ & (N - 1);
    this.x[k] = x; this.y[k] = y; this.born[k] = t; this.ink[k] = ink;
    this.values[k]=value;
    this.labels[k] = ink === 4 ? '×' + value : String(Math.ceil(value));
  }
  draw(c: CanvasRenderingContext2D, tick: number) {
    this.impacts.draw(c,tick);
    // Newest first: a hit in a very dense pack must not be displaced by a fading number.
    for (let k = 1; k <= N; k++) {
      const i = (this.cursor - k) & (N - 1), age = tick - this.born[i];
      if (age < 0 || age >= LIFE) continue;
      const ink = this.ink[i], kind = ink === 1 || ink === 4 ? 'critical' : 'damage';
      const y = this.y[i] - 7 - age * 0.3;
      worldLabel(c, this.labels[i], this.x[i], y, kind, colors[ink], Math.min(1, (LIFE - age) / 11));
    }
  }
}
function marksFor(sim: SimulationEngine) {
  const prior = worlds.get(sim);
  if (prior) return prior;
  const marks = new BattleMarks();
  worlds.set(sim, marks);
  return marks;
}
export function bindBattleActor(sim: SimulationEngine, enemy: Enemy) {
  const prior = actors.get(enemy);
  if (!prior || prior.sim !== sim)
    actors.set(enemy,{sim,marks:marksFor(sim),last:-100,guard:false,mark:-1,dot:false});
}
export function resetBattleMarks(sim: SimulationEngine) {
  const marks = worlds.get(sim);
  if (marks) { marks.born.fill(-LIFE - 1); marks.cursor = 0; marks.impacts.clear(); }
}
export function bindBattleCue(sim:SimulationEngine,callback:(kind:ContactCue,x:number,y:number)=>void) {
  marksFor(sim).cue=callback;
}
export function markWeaponContact(e:Enemy,x:number,y:number,dx:number,dy:number,damage:number,fatal:boolean) {
  const a=actors.get(e); if(!a)return;
  const t=a.sim.ticks,guard=damage<=0;
  if(!fatal&&a.guard===guard&&t-a.last<5)return;
  a.last=t; a.guard=guard;
  a.marks.impacts.add(t,x,y,dx,dy,damage,fatal);
  if(!fatal) a.marks.cue?.(guard?'guard':'strike',x,y);
}
export function drawContactHealth(c:CanvasRenderingContext2D,e:Enemy,x:number,y:number) {
  const a=actors.get(e); if(!a||a.sim.ticks-a.last>42||a.guard)return;
  const width=Math.max(9,e.width), left=Math.floor(x-width/2),top=Math.floor(y-e.height/2)-5;
  c.fillStyle='#140f1c';c.fillRect(left-1,top-1,width+2,4);
  c.fillStyle='#663d37';c.fillRect(left,top,width,2);
  c.fillStyle='#f7c178';c.fillRect(left,top,Math.max(1,width*e.hp/Math.max(e.hp,e.maxHp||e.hp)),2);
}
export function emitBattleDamage(e: Enemy, amount: number, source: string, critical: boolean) {
  const item = actors.get(e);
  if (!item || amount <= 0) return;
  const ink = critical ? 1 : /腐蚀|酸/.test(source) ? 2 : /电|冰|涡/.test(source) ? 3 : 0;
  const m=item.marks,t=item.sim.ticks;
  // DOT is one readable accumulated number rather than ten little 1s per second.
  const q=item.mark;
  const dot=!critical&&/环境|腐蚀|火焰|熔岩|电击/.test(source);
  if(dot&&item.dot&&q>=0&&m.cursor-q<=N&&
    t-m.born[q&(N-1)]<12&&m.ink[q&(N-1)]===ink) {
    const i=q&(N-1);m.values[i]=Math.min(999,m.values[i]+amount);
    m.labels[i]=String(Math.ceil(m.values[i]));return;
  }
  item.mark=m.cursor;item.dot=dot;
  m.put(t,e.x+e.width/2,e.y,Math.min(999,amount),ink);
}
export function markEnvironmentalKill(sim: SimulationEngine, x: number, y: number, multiplier: 2 | 3) {
  marksFor(sim).put(sim.ticks, x, y - 3, multiplier, 4);
}
export function drawBattleMarks(sim: SimulationEngine, c: CanvasRenderingContext2D) {
  worlds.get(sim)?.draw(c, sim.ticks);
}
