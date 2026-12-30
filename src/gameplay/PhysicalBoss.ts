import { abyssBossNames, restoreRings, ringState, type Rings } from './bosses/AbyssBossVariants';
import { cageImpact, cageHint, drawCage, installVents, routeArc, stepRings } from './bosses/SuperconductingCage';
import { worldLabel } from '../ui/WorldLettering';
import { drawBossBody } from './BossSprites';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import type { BossCrucible } from './BossCrucible';
import type { BossView } from './CrucibleArtillery';
import type { Player } from './Player';
import type { Enemies } from './Enemies';
import type { SpellTarget } from './WandCatalog';
import { enemyLineOfSight } from './EnemyTerrain';
import { nodeX } from './PhysicalBossHall';
import { PhysicalBossNode } from './PhysicalBossNode';
import { PhysicalBossStorm } from './PhysicalBossStorm';

export type FaradayAction = { id: number; kind: 'coil' | 'repair' | 'magnet'; x: number; y: number };
const coilSites: FaradayAction[] = nodeX.map((x, id) => ({ id, kind: 'coil', x, y: 704 }));
const repairs = coilSites.map((q): FaradayAction => ({ ...q, kind: 'repair' }));
const magnetSite: FaradayAction = { id: 3, kind: 'magnet', x: 800, y: 651 };
const phases = ['磁约束铁壳', '楞次风暴', '裸露熔核', '感应已熄灭'];
export class PhysicalBoss {
  declare rings?: Rings;
  get variantId() { return this.rings ? 'faraday_superconducting' as const : undefined; }
  get name() { return this.variantId ? abyssBossNames[this.variantId] : '感应巨像 · 法拉第熔核'; }
  readonly x = 800;
  readonly y = 620;
  readonly radius = 38;
  readonly shellMax = 3;
  readonly maxHp: number;
  readonly falling = false;
  readonly core: SpellTarget;
  readonly targets: SpellTarget[];
  anchors = nodeX.map(x => new PhysicalBossNode(x));
  storm: PhysicalBossStorm;
  onCue?: BossCrucible['onCue'];
  onDefeated?: () => void;
  readonly events = { quenches: 0, chainsBroken: 0, slams: 0, volleys: 0, spawns: 0, heatPulses: 0, defeats: 0 };
  private data = { hp: 640, stun: 0, warn: 0, stormTicks: 0, aimX: 0, aimY: 0, clock: 0, lastTick: -1 };
  constructor(readonly sim: SimulationEngine, readonly mainline = false, superconducting = false) {
    if (superconducting && !mainline) {
      this.rings = ringState();
      installVents(sim);
    }
    this.maxHp = this.data.hp = mainline ? 330 : 640;
    this.storm = new PhysicalBossStorm(mainline ? 8 : 16);
    const boss = this;
    this.core = {
      combatant: true, get hp() { return boss.hp; }, get dead() { return boss.dead; },
      x: this.x - 38, y: this.y - 38, width: 77, height: 77, wet: 0,
      containsPoint: (x, y) => Math.hypot(x - this.x, y - this.y) <= 38,
      onRigImpact: rig => {
        if (this.rings && this.phase === 1) cageImpact(this.rings,rig);
      },
      hurt: (amount,source,projectile) => {
        if (this.phase === 1 && routeArc(this.rings,amount,projectile ?? source)) return;
        this.damage(amount);
      },
      onFieldHeat: (x, y, dose, kind) => {
        if (!(dose > 0) || !Number.isFinite(dose)) return;
        for (const a of this.anchors) {
          if (a.broken || x < a.x - 4 || x >= a.x + 4 || y < a.y + 6 || y >= a.y + 10) continue;
          if (kind === 'eddy') a.induction += dose;
          else a.joule += dose;
        }
      },
    };
    this.targets = [this.core];
  }
  get hp() { return this.data.hp; }
  get dead() { return !this.hp; }
  get stunTicks() { return this.data.stun; }
  get overloadTicks() { return this.stunTicks; }
  get telegraphTicks() { return this.data.warn; }
  get shellHp() { return 3 - this.events.chainsBroken; }
  get phase(): 1 | 2 | 3 | 4 { return this.dead ? 4 : this.shellHp ? 1 : !this.storm.recovered ? 2 : 3; }
  get hint() {
    if (this.rings && !this.dead && (this.phase === 1 || this.rings.airTicks)) return cageHint(this.rings);
    return this.phase === 1 ? '靠近节点 E 加装线圈 · 或过流熔断 / 刚体撞击' :
      this.phase === 2 ? '靠近核下 E 放磁锚反弹铁屑 · 或点燃电解气泡' :
      this.dead ? '出口已解封' : '失磁 · 击破熔核';
  }
  /** One read-only selector drives touch CTA, keyboard eligibility and the compass. */
  supplyTarget(p: Player, reachable = true): FaradayAction | undefined {
    if (p.dead) return;
    const x = p.x + p.width / 2, y = p.y + p.height / 2;
    if (this.phase === 2) {
      if (this.storm.canCounter(this.sim) && (!reachable || (x - 800) ** 2 + (y - 651) ** 2 < 67 ** 2)) {
        return magnetSite;
      }
    } else if (this.phase === 1) {
      let best: FaradayAction | undefined, distance = reachable ? 46 ** 2 : Infinity;
      for (const q of coilSites) {
        const r = (x - q.x) ** 2 + (y - q.y) ** 2;
        if (r >= distance) continue;
        const mode = this.anchors[q.id].supplyMode(this.sim);
        if (mode) { best = mode === 'repair' ? repairs[q.id] : q; distance = r; }
      }
      return best;
    }
  }
  supply(p: Player, expected?: FaradayAction) {
    const q = this.supplyTarget(p);
    if (!q || expected && expected !== q) return false;
    return q.kind === 'magnet' ? this.storm.counter(this.sim) : this.anchors[q.id].supply(this.sim);
  }
  private damage(n: number) {
    if (this.phase !== 3 || !Number.isFinite(n) || n <= 0) return;
    this.data.hp = Math.max(0, this.hp - n * (this.stunTicks ? 1.5 : 1));
    if (!this.dead) return;
    this.events.defeats++;
    this.data.warn = 0;
    this.sim.airflow.impulse(this.x, this.y, 92, 8);
    this.onCue?.('death');
    this.onDefeated?.();
  }
  blast(x: number, y: number, radius: number, strength: number) {
    if (Math.hypot(x - this.x, y - this.y) <= radius + 38) this.damage(strength);
  }

  private pulse(p: Player, v?: BossView) {
    const d = this.data, x = p.x + p.width / 2, y = p.y + p.height / 2;
    if (p.dead || v && (this.x + 38 < v.x || this.x - 38 > v.x + v.width ||
        this.y + 38 < v.y || this.y - 38 > v.y + v.height) ||
        !enemyLineOfSight(this.sim, this.x, this.y, x, y)) {
      d.warn = d.clock = 0;
      return;
    }
    if (!d.warn) {
      if (++d.clock < (this.phase === 1 ? 108 : 60) + (this.mainline ? 36 : 0)) return;
      d.aimX = x; d.aimY = y; d.warn = 42;
      this.onCue?.('charge');
      return;
    }
    if (--d.warn) return;
    d.clock = 0;
    this.events.volleys++;
    if (!enemyLineOfSight(this.sim, this.x, this.y, d.aimX, d.aimY)) return;
    this.sim.airflow.impulse(d.aimX, d.aimY, 25, 4);
    if (Math.hypot(x - d.aimX, y - d.aimY) < 15) p.hurt(this.mainline ? 8 : 15, '法拉第脉冲');
    this.onCue?.('slam', d.aimX, d.aimY);
  }
  step(p: Player, _enemies: Enemies, view?: BossView) {
    const s = this.sim, d = this.data;
    if (this.dead || d.lastTick === s.ticks) return;
    d.lastTick = s.ticks;
    if (this.rings) {
      stepRings(s,this.rings,this.anchors,this.phase === 1);
      if (this.rings.age%1500 === 1440) this.onCue?.('charge');
      if (this.rings.age%1500 === 0) this.onCue?.('slam',this.x,this.y);
    }
    if (this.phase === 1) {
      for (const a of this.anchors) if (a.step(s)) {
        this.events.chainsBroken++;
        this.onCue?.('chain', a.x, a.y);
      }
      if (!this.shellHp) {
        this.storm.activate(s);
        d.warn = d.clock = 0;
        this.onCue?.('break');
      }
    } else if (this.phase === 2) {
      if (d.stormTicks % 90 === 0) this.onCue?.('charge');
      this.storm.step(s, p, ++d.stormTicks);
      if (this.storm.recovered) {
        this.events.slams++;
        this.onCue?.('slam');
        d.stun = 120;
        d.clock = d.warn = 0;
      }
    }
    if (d.stun) d.stun--;
    else this.pulse(p, view);
  }
  light(f: LightField) {
    if (this.dead) return;
    f.emit(this.x, this.y, this.phase === 3 ? 255 : 90, 144, this.phase === 3 ? 44 : 244);
    for (const a of this.anchors) if (!a.broken) f.emit(a.x, a.y, 80, 160, 245);
  }
  draw(c: CanvasRenderingContext2D, ox = 0, oy = 0) {
    if (this.dead) return;
    c.save();
    c.translate(-ox, -oy);
    const d = this.data;
    for (const a of this.anchors) {
      c.fillStyle = a.broken ? '#f59b57' : '#94fff3';
      const title = a.release || (!a.canSupply(this.sim) || a.induction + a.joule ? '升温中' : '稳压节点');
      worldLabel(c, title, a.x, a.y - 19, 'action', c.fillStyle);
      if (a.broken) continue;
      for (let k = 0; k < 20; k++) {
        const t = (k + (d.lastTick % 8) / 8) / 20;
        c.fillRect(a.x + (800 - a.x) * t | 0, a.y - 84 * t | 0, 2, 1);
      }
    }
    if (this.phase === 2) {
      c.fillStyle = this.storm.bz > 0 ? '#ffa789' : '#74f0fc';
      worldLabel(c, this.storm.canCounter(this.sim) ? '安放磁锚' : '磁锚已就位', 800, 681, 'action', c.fillStyle);
      const port = this.storm.flight.port(this.sim);
      if (port && d.stormTicks % 90 < 45) for (let y = 658; y < 714; y += 5) c.fillRect(port - 1, y, 2, 2);
      if (this.storm.shard) c.fillRect(this.storm.flight.x - 2, this.storm.shard | 0, 4, 4);
    }
    if (d.warn) {
      c.strokeStyle = '#ff8e77'; c.beginPath(); c.moveTo(800, 620); c.lineTo(d.aimX, d.aimY);
      c.stroke(); c.beginPath(); c.arc(d.aimX, d.aimY, 15 + d.warn / 3, 0, 2 * Math.PI); c.stroke();
    }
    c.translate(800, 620);
    const warn = this.phase === 2 && !this.storm.shard ? Math.max(0, 45 - d.stormTicks % 90) : 0;
    if (this.rings) drawCage(c,this.rings,this.phase === 1);
    drawBossBody(c, this, d.lastTick, true, this.storm.bz, warn);
    c.restore();
  }
  snapshot() {
    return { encounter: 'faraday' as const, ...(this.rings ? { variantId:this.variantId, rings:{...this.rings} } : {}),
      name: this.name, hp: this.hp, maxHp: this.maxHp, shellHp: this.shellHp, shellMax: this.shellMax,
      x: this.x, y: this.y, phase: this.phase, phaseText: phases[this.phase - 1], dead: this.dead,
      hint: this.hint, anchors: this.anchors.map(a => a.snapshot()),
      stunTicks: this.stunTicks, overloadTicks: this.overloadTicks,
      telegraphTicks: this.telegraphTicks, falling: false, landed: false, adds: 0, shots: Number(!!this.storm.shard),
      events: { ...this.events }, bz: this.storm.bz, bubbles: this.storm.bubbles, recovered: this.storm.recovered };
  }
  save() {
    return { version: 1, ...(this.mainline ? { mainline: true } : {}),
      ...(this.rings ? { rings: { ...this.rings } } : {}),
      state: { ...this.data }, events: { ...this.events }, storm: this.storm.save(),
      nodes: this.anchors.map(a => a.save()) };
  }
  restore(v: ReturnType<PhysicalBoss['save']>) {
    const d = v.state;
    if (v.version !== 1 || v.nodes.length !== 3 || !Object.values(d).every(Number.isFinite) ||
      d.lastTick < -1 || d.hp < 0 || d.hp > this.maxHp || d.warn < 0 || d.warn > 42 || d.stormTicks < 0 ||
      !Object.values(v.events).every(n => Number.isSafeInteger(n) && n >= 0)) throw RangeError('Invalid Faraday save');
    const nodes = nodeX.map((x, i) => {
      const node = new PhysicalBossNode(x);
      node.restore(v.nodes[i]);
      return node;
    });
    const storm = new PhysicalBossStorm(this.mainline ? 8 : 16);
    storm.restore(v.storm);
    if (v.events.chainsBroken !== nodes.filter(a => a.broken).length ||
      (storm.recovered && v.events.chainsBroken < 3) || (!storm.recovered && d.hp !== this.maxHp) ||
      v.events.defeats !== Number(!d.hp)) throw RangeError('Inconsistent regulator record');
    if (v.rings && this.mainline) throw RangeError('Unexpected cage');
    this.rings = v.rings ? restoreRings(v.rings) : undefined;
    this.data = { ...d };
    Object.assign(this.events, v.events);
    this.anchors = nodes; this.storm = storm;
  }
}
