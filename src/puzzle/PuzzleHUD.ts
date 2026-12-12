import { PUZZLE_LEVELS } from './PuzzleLevels';
import { PUZZLE_TOOLS, type PuzzleTool } from './PuzzleTypes';
import type { PuzzleManager } from './PuzzleManager';
import type { PuzzleResult } from './PuzzleVerifier';
import { get } from '../ui/HUD';

const KEY = 'mininoita.puzzle-stars.v1';
const NAMES: Record<PuzzleTool, string> = {
  WATER: '水',
  OIL: '原油',
  ACID: '酸液',
  SPARK: '火花',
  ARC: '电弧',
  MINI_BOMB: '微型爆破',
};
const TINT: Record<PuzzleTool, string> = {
  WATER: '#60b6ee',
  OIL: '#e6b45f',
  ACID: '#9bd973',
  SPARK: '#ff9b61',
  ARC: '#78deff',
  MINI_BOMB: '#eaa0bb',
};
const text = (e: HTMLElement, s: string) => {
  if (e.textContent !== s) e.textContent = s;
};
export function puzzleStars(): Record<string, number> {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  } catch {
    return {};
  }
}
export class PuzzleHUD {
  selected: PuzzleTool = 'WATER';
  private readonly panel = get('puzzlePanel');
  private readonly top = get('puzzleTop');
  private readonly title = get('puzzleTitle');
  private readonly hint = get('puzzleHint');
  private readonly cards = get('puzzleCards');
  private readonly brush = get('puzzleTools');
  private readonly status = get('puzzleStatus');
  private readonly results = get('puzzleResults');
  private readonly demo = get<HTMLButtonElement>('puzzleDemo');
  private readonly run = get<HTMLButtonElement>('puzzleRun');
  private readonly next = get<HTMLButtonElement>('puzzleNext');
  private readonly goals = get('puzzleGoals');
  private readonly debug = get('puzzleDebug');
  private readonly radius = get<HTMLInputElement>('puzzleRadius');
  private readonly tools = new Map<PuzzleTool, HTMLButtonElement>();
  private readonly levelButtons: HTMLButtonElement[] = [];
  private currentLevel = -1;
  private active = false;
  private debugOpen = false;
  private goalKey = '';
  private scored = false;
  private stars = puzzleStars();
  constructor(
    public manager: PuzzleManager,
    load: (i: number) => void,
    toggle: () => void,
    reset: () => void,
    demo: () => void,
    verify: () => Promise<{ passed: boolean; results: PuzzleResult[] }>,
  ) {
    for (const l of PUZZLE_LEVELS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'puzzle-card';
      b.title = l.mechanic;
      b.onclick = () => load(l.id);
      this.levelButtons.push(b);
      this.cards.append(b);
    }
    this.run.onclick = toggle;
    get('puzzleReset').onclick = reset;
    this.next.onclick = () => load(this.manager.level.id + 1);
    this.demo.onclick = demo;
    this.radius.oninput = () => text(get('puzzleRadiusValue'), this.radius.value + ' px');
    get<HTMLButtonElement>('puzzleDebugToggle').onclick = () => this.toggleDebug();
    const check = get<HTMLButtonElement>('puzzleVerify');
    check.onclick = async () => {
      check.disabled = true;
      this.results.replaceChildren();
      text(this.results, '正在让同一套物理引擎逐关运行参考解法…');
      try {
        const report = await verify();
        this.results.replaceChildren();
        const h = document.createElement('strong');
        h.textContent =
          report.results.filter((x) => x.pass).length + '/' + report.results.length + ' 关通过';
        this.results.append(h);
        for (const x of report.results) {
          const line = document.createElement('div');
          line.textContent =
            x.id +
            ' · ' +
            x.title +
            '：' +
            (x.pass ? 'PASS' : 'FAIL') +
            ' · ' +
            x.ticks +
            ' 帧' +
            (x.reason ? ' · ' + x.reason : '');
          this.results.append(line);
        }
      } catch (e) {
        text(this.results, String(e));
      } finally {
        check.disabled = false;
      }
    };
    for (const key of PUZZLE_TOOLS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.setProperty('--tool-color', TINT[key]);
      b.onclick = () => {
        this.selected = key;
        this.update(false);
      };
      this.tools.set(key, b);
      this.brush.append(b);
    }
  }
  get brushRadius() {
    return this.isLiquid() ? this.radius.valueAsNumber : 0;
  }
  isLiquid() {
    return this.selected === 'WATER' || this.selected === 'OIL' || this.selected === 'ACID';
  }
  visible(on: boolean) {
    this.active = on;
    this.panel.hidden = this.top.hidden = !on;
    document.body.classList.toggle('puzzle-mode', on);
    this.debug.hidden = !on || !this.debugOpen;
  }
  toggleDebug() {
    this.debugOpen = !this.debugOpen;
    this.debug.hidden = !this.active || !this.debugOpen;
  }
  resetView() {
    this.scored = false;
    this.goalKey = '';
    this.update(false);
  }
  update(demoing: boolean) {
    if (!this.active || !this.manager.level) return;
    const p = this.manager,
      l = p.level,
      key = l.id;
    if (this.currentLevel !== key) {
      this.currentLevel = key;
      this.scored = false;
      this.goalKey = '';
      this.selected = PUZZLE_TOOLS.find((k) => (l.quota[k] ?? 0) > 0) ?? 'WATER';
      text(this.title, String(key).padStart(2, '0') + ' · ' + l.title);
      text(this.hint, l.hint);
    }
    const labels =
      p.status === 'planning'
        ? '暂停布署'
        : p.status === 'running'
          ? '模拟运行中'
          : p.status === 'won'
            ? '谜题已解'
            : '本次未解开';
    text(this.status, labels + ' · ' + p.elapsed + ' 步' + (demoing ? ' · 参考演示' : ''));
    text(this.run, p.status === 'running' ? '暂停布署' : '启动模拟');
    this.run.disabled = p.status === 'won' || p.status === 'failed';
    this.next.hidden = p.status !== 'won' || l.id >= 8;
    this.demo.disabled = demoing;
    for (const [tool, b] of this.tools) {
      const n = p.remaining[tool] ?? 0,
        liquid = tool === 'WATER' || tool === 'OIL' || tool === 'ACID';
      b.hidden = !l.quota[tool];
      b.disabled = n === 0 || p.status === 'won' || p.status === 'failed';
      text(b, NAMES[tool] + ' ' + n + (liquid ? ' px' : ' 次'));
      b.setAttribute('aria-pressed', String(tool === this.selected));
      b.title = liquid ? '只扣实际写入的空白像素' : '只在触发成功时扣一次';
    }
    if (!p.level.quota[this.selected])
      this.selected = PUZZLE_TOOLS.find((k) => (p.level.quota[k] ?? 0) > 0) ?? 'WATER';
    this.radius.disabled = !this.isLiquid();
    if (p.status === 'won' && !this.scored && !demoing) {
      this.scored = true;
      this.stars[key] = Math.max(this.stars[key] ?? 0, p.stars);
      try {
        localStorage.setItem(KEY, JSON.stringify(this.stars));
      } catch {
        /* storage may be unavailable */
      }
    }
    this.levelButtons.forEach((b, i) => {
      const l = PUZZLE_LEVELS[i],
        n = this.stars[l.id] ?? 0;
      b.setAttribute('aria-pressed', String(l.id === key));
      text(b, l.id + ' · ' + l.title + '  ' + (n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '☆☆☆'));
    });
    const goalKey = p.sensors.map((s) => [s.id, s.currentCount]).join(';') + ':' + p.status;
    if (this.goalKey !== goalKey) {
      this.goalKey = goalKey;
      this.goals.replaceChildren();
      for (const s of p.sensors) {
        const line = document.createElement('div');
        line.textContent = s.label + ' ' + (s.currentCount ?? 0) + '/' + s.threshold;
        this.goals.append(line);
      }
      if (p.status === 'won') {
        const done = document.createElement('strong');
        done.textContent = '过关 · ' + '★'.repeat(p.stars) + (demoing ? '（演示不计星）' : '');
        this.goals.append(done);
      }
      if (p.status === 'failed') {
        const done = document.createElement('strong');
        done.textContent = p.elapsed >= 2000 ? '已用完 2000 步，重置后再试。' : '机关失败，重置后再试。';
        this.goals.append(done);
      }
    }
  }
}
