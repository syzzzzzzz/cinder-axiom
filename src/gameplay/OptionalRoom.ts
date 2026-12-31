import { emitDiscovery } from '../progression/DiscoverySignals';
import { PROJECTILE_NAMES, type Projectile } from './WandCatalog';
import { ELEMENT_IDS } from './ElementSpellStats';
import { AIR, METAL, WOOD, SOLID, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';
import type { Enemies } from './Enemies';
import type { FloorLayout } from './WorldGen';
import type { TowerLayout, TowerRect } from './TowerGen';

type State = 'offered' | 'active' | 'ready' | 'claimed' | 'expired';
type Point = { x: number; y: number };

/** A side contract, never a gate: no terrain is added to doors, shafts or the walking belt. */
export class OptionalRoom {
  static sideAnchors(...rooms: (OptionalRoom | undefined)[]) {
    return rooms.flatMap(room => room ? [room.pos] : []);
  }
  state: State = 'offered';
  readonly variant: 'legacy' | 'cursed' | 'breach';
  guardian?: Enemy;
  openedRoof = false;
  private readonly cageCells: number[] = [];
  remaining: number;
  readonly reward: number;
  readonly scroll?: Projectile;
  readonly key: Point;
  readonly chestIndex: number;
  readonly pos: Point;
  constructor(
    readonly sim: SimulationEngine,
    layout: FloorLayout,
    tower: TowerLayout | null,
    readonly depth: number,
    known: readonly Projectile[],
    forced?: 'cursed' | 'breach',
    private readonly gate?: TowerRect,
  ) {
    this.variant = forced ?? (!(tower?.macro || tower?.grammar) ? 'legacy' : depth % 2 ? 'cursed' : 'breach');
    const deck: Projectile[] = (tower?.macro || tower?.grammar) ? [...ELEMENT_IDS] : [
      'CHAIN_LIGHTNING', 'ACID_FLASK', 'WATER_FLASK', 'FIREBALL', 'MINING_LASER',
      ...ELEMENT_IDS];
    this.scroll = deck.slice(depth % deck.length).concat(deck.slice(0, depth % deck.length))
      .find((card) => !known.includes(card));
    this.reward = 32 + 7 * Math.min(depth, 15);
    this.remaining = 60 * (65 + Math.min(depth, 10) * 2);
    const boxes = tower?.chests ?? [];
    const branch = tower?.macro?.branch.at(-1);
    const room = (forced === 'breach' ? tower?.grammar?.challengeRoom : tower?.grammar?.branchRoom) ??
      (branch !== undefined ? tower?.rooms[branch] : undefined);
    this.chestIndex = room ? boxes.findIndex(q => q.x >= room.x && q.x < room.x + room.width &&
      q.y >= room.y && q.y < room.y + room.height) : boxes.length ? Math.floor(boxes.length / 2) : -1;
    const anchor = boxes[this.chestIndex] ?? layout.enemies[Math.floor(layout.enemies.length / 2)] ?? layout.exit;
    this.pos = { x: anchor.x, y: anchor.y };
    // The hanging wooden seal sits above interaction height, not across the required exit route.
    this.key = { x: anchor.x - 5, y: anchor.y - 21 };
    if (this.variant === 'breach' && forced === 'breach' && !this.gate) {
      // Narrow optional rooms keep the challenge lock on the reward, never a metal plug in a trail.
      if(tower?.grammar?.challengeCage!==false)this.cage();
      return;
    }
    if (this.variant !== 'legacy') return;
    for (let dy = 0; dy < 3; dy++)
      for (let dx = 0; dx < 11; dx++) sim.brush(this.key.x + dx, this.key.y + dy, 0, WOOD);
  }
  private cage() {
    const w=this.sim.world, px=Math.floor(this.pos.x),py=Math.floor(this.pos.y);
    for(let y=py-10;y<=py+5;y++) for(let x=px-9;x<=px+9;x++) {
      if (y>py-9 && x>px-8 && x<px+8) continue;
      const i=y*w.width+x;
      if (w.mat[i]===AIR && this.sim.brush(x,y,0,METAL)) this.cageCells.push(i);
    }
  }
  nearby(x: number, y: number) {
    return Math.hypot(this.pos.x - x, this.pos.y - y) < 23;
  }
  get actionable() {
    return this.state === 'ready' || this.state === 'offered' && this.variant !== 'breach';
  }
  get prompt() {
    const loot = this.reward + ' 金' + (this.scroll ? ' + ' + PROJECTILE_NAMES[this.scroll] + '卷轴' : '');
    if (this.state === 'offered' && this.variant === 'cursed') return '开启后直接受伤 ×2（25 秒） · ' + loot;
    if (this.state === 'offered' && this.variant === 'breach') return '破顶挑战门：本层环境杀 + 破顶杀 ≥ 2';
    if (this.state === 'offered') return '诅咒密室 · 限时破木封、击败精英 · ' + loot + '（可绕过）';
    if (this.state === 'ready') return '领取诅咒宝藏 · ' + loot;
    if (this.state === 'expired') return '诅咒宝藏已消失';
    if (this.state === 'active')
      return '密室 ' + Math.ceil(this.remaining / 60) + 's · ' +
        (this.openedRoof ? '木封已破' : '击穿箱顶木封') + ' · ' +
        (this.guardian?.dead ? '守卫已倒' : '击败精英守卫');
    return '密室已清空';
  }
  use(enemies: Enemies, pay: (gold: number) => void) {
    if (this.state === 'ready' || this.state === 'offered' && this.variant === 'cursed') {
      this.state = 'claimed';
      pay(this.reward);
      return true;
    }
    if (this.state !== 'offered' || this.variant !== 'legacy') return false;
    // spawnOne checks real collision and boundaries. Search both sides rather than spawn in the player.
    const kind = this.depth % 2 ? 'OIL_SLIME' : 'MIST_DAMPENER';
    for (let d = 38; d <= 102; d += 8)
      for (const sign of [-1, 1])
        for (let h = -4; h <= 56; h += 6) {
          if (!enemies.spawnOne(this.sim, kind, this.pos.x + d * sign, this.pos.y - h, true)) continue;
          const targets = enemies.targets;
          this.guardian = targets[targets.length - 1];
          this.state = 'active';
          return true;
        }
    return false;
  }
  step(enemies?: Enemies) {
    if (this.variant === 'breach' && this.state === 'offered' && enemies &&
      enemies.envKills + enemies.breachKills >= 2) {
      this.state = 'ready'; emitDiscovery(this.sim.world,'D05');
      const g = this.gate, w = this.sim.world;
      if (g) {
        for (let y=g.y;y<g.y+g.height;y++) for (let x=g.x;x<g.x+g.width;x++)
          if (w.mat[y*w.width+x]===METAL) this.sim.brush(x,y,0,AIR);
      } else for (const i of this.cageCells) {
        if (w.mat[i]===METAL) this.sim.brush(i%w.width,Math.floor(i/w.width),0,AIR);
      }
    }
    if (this.state !== 'active') return;
    const { world } = this.sim;
    for (let x = this.key.x; !this.openedRoof && x < this.key.x + 11; x++) {
      let through = true;
      for (let y = this.key.y; y < this.key.y + 3; y++) {
        const m = world.mat[y * world.width + x];
        if (m !== AIR && phase[m] === SOLID) through = false;
      }
      if (through) this.openedRoof = true;
    }
    if (this.openedRoof && this.guardian?.dead) this.state = 'ready';
    else if (--this.remaining <= 0) this.state = 'expired';
  }
  draw(c: CanvasRenderingContext2D) {
    const { x, y } = this.pos;
    c.fillStyle = this.state === 'ready' ? '#ffe59d' : '#ad52ca';
    c.fillRect(x - 5, y - 3, 11, 6);
    c.fillStyle = '#402650';
    c.fillRect(x - 4, y - 1, 9, 1);
    c.fillStyle = '#f1b1fc';
    c.fillRect(x, y - 2, 1, 3);
  }
}
