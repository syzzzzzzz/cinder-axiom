import { interactiveKinds, speciesBook } from '../gameplay/enemies/BiomeInteractiveEnemies';
import { english } from '../i18n/locale';
import { deathCause } from './DeathReportBrief';
import './incident-report.css';
import { t, term } from '../i18n/messages';
import { dismissOnBackdrop } from './MobileDismiss';
import { SHOWCASES } from './Presets';
import { BIOMES, BIOME_IDS } from '../gameplay/Biomes';
import { BASE_MUTATOR_IDS as MUTATOR_IDS, MUTATOR_NAMES } from '../gameplay/Mutators';
import { PUZZLE_LEVELS } from '../puzzle/PuzzleLevels';
import { puzzleStars } from '../puzzle/PuzzleHUD';
import { labInks } from './LabBrushes';
import { cssColor } from '../core/materials';
import type { EnemyKind } from '../gameplay/WorldGen';
import type { DungeonLab } from '../gameplay/DungeonLab';
import type { StartRunOptions } from '../game/GameTypes';
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Callbacks = {
  startRoguelike: (seed: string, opts: StartRunOptions) => void;
  loadPuzzle: (id: number) => void;
  loadPreset: (id: number) => void;
  resume: () => void;
  restart: () => void;
  home: () => void;
  pause: () => void;
  volume: (v: number) => void;
  toggleMutator: (id: string) => void;
  drawer?: (open: boolean) => void;
  freshRun: () => void;
  stopInput: () => void;
};
const inks: [number, string][] = [
  [1, '石墙'],
  [4, '木材'],
  [2, '沙'],
  [3, '水'],
  [5, t('油')],
  [7, t('酸')],
  [6, '岩浆'],
  [8, '火药'],
  [9, '金属'],
  [18, '冰'],
  [19, '晶石'],
  [20, '液氮凝胶'],
  [21, '铝热剂'],
  [22, '粘性焦油'],
  [23, '挥发乙醚'],
  [24, '吸能泥浆'],
  [25, '棱镜晶石'],
  [10, t('火')],
  [14, '电火花'],
  ...labInks,
];
const enemies: [EnemyKind, string][] = [
  ...interactiveKinds.map((k): [EnemyKind,string] => [k, term(speciesBook[k].name)]),
  ['OIL_SLIME', '焦油史莱姆'],
  ['FIRE_WISP', '熔岩火灵'],
  ['STONE_TURRET', '岩石炮台'],
  ['POWDER_BEETLE', '火药甲虫'],
  ['MIST_DAMPENER', '湿雾压制者'],
  ['MASON_GOLEM', '石匠构装体'],
  ['FROST_MOTH', '霜晶蛾'],
  ['ACID_CARRIER', '高压酸液虫'],
  ['ARC_DRONE', '电弧无人机'],
  ['GAS_STALKER', '毒气潜伏者'],
  ['ICE_CHARGER', '冰原冲撞兽'],
  ['PRISM_TURRET', '棱镜炮台'],
  ['CRYSTAL_SPIRIT', '晶石灵体'],
];
const btn = (box: string, label: string, fn: () => void) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = fn;
  el(box).append(b);
  return b;
};
const checked = (e: HTMLElement, b: boolean) => e.setAttribute('aria-pressed', String(b));
const seed = () =>
  Array.from(crypto.getRandomValues(new Uint16Array(2)), (v) =>
    v.toString(36).toUpperCase().padStart(3, '0'),
  ).join('-');
const art = [
  '<path d="M2 31h48v4H2zm4-4h5v-9h4v-6h5V8h6V5h4v3h6v4h5v6h4v9h3v4H34V19h-4v-4h-6v4h-4v12H6z"/>' +
    '<path opacity=".45" d="M3 9h4V5h3v4h4v2h-4v5H7v-5H3z"/>',
  '<path d="M17 4h19v4h-3v10l11 13v4H8v-4l12-14V8h-3zm8 4v11l-8 10h18l-7-10V8z"/>' +
    '<path opacity=".6" d="M6 11h4v4H6zm30 4h4v4h-4zm3-10h4v4h-4z"/>',
  '<path d="M3 29h45v6H3zm5-6h13v5H8zm18-6h16v11H26zm-16-4h12v8H10zm18-4h10v6H28z"/>' +
    '<path opacity=".65" d="M10 2h3v3h3v2h-3v4h-3V7H6V5h4zm32 0h3v3h-3z"/>',
  '<path d="M3 6h44v25H3zm3 3v19h38V9z"/><path d="M8 21h6l4-8 6 12 5-9 3 3h10v2H31l-2-2-5 10-6-12-3 6H8z"/>',
];
export class ModeHub {
  tool: 'material' | 'enemy' = 'material';
  material = 3;
  enemy: EnemyKind = 'OIL_SLIME';
  elite = false;
  radius = 6;
  drawerOpen = false;
  private mode = 'MENU';
  private page = 'run';
  private report: ReturnType<DungeonLab['accidentReport']> | null = null;
  constructor(private c: Callbacks) {
    const utility = el<HTMLDialogElement>('hubUtilityPanel');
    el('hubUtility').onclick = () => { c.stopInput(); utility.showModal(); };
    const close = () => { c.stopInput(); utility.close(); };
    el('hubUtilityClose').onclick = close;
    utility.oncancel = e => { e.preventDefault(); close(); };
    dismissOnBackdrop(utility, close);
    el('hubStart').onclick = () => {
      c.stopInput();
      c.startRoguelike(seed(), { large: true, starterKit: 'oil', chooseKit: false });
    };
    const cards = el('hubCards').querySelectorAll<HTMLButtonElement>('button');
    cards.forEach((b, i) => {
      b.insertAdjacentHTML(
        'afterbegin',
        '<svg aria-hidden="true" viewBox="0 0 50 36" fill="currentColor">' + art[i] + '</svg>',
      );
      b.onclick = () => this.selectPage(b.dataset.page!);
    });
    const biome = el<HTMLSelectElement>('hubBiome');
    biome.add(new Option(t('随机生态'), ''));
    for (const id of BIOME_IDS) biome.add(new Option(term(BIOMES[id].name), id));
    for (const id of MUTATOR_IDS) {
      const l = document.createElement('label'),
        i = document.createElement('input');
      i.type = 'checkbox';
      i.value = id;
      l.append(i, term(MUTATOR_NAMES[id]));
      el('hubMutators').append(l);
      btn('hubLiveMutators', term(MUTATOR_NAMES[id]), () => c.toggleMutator(id)).dataset.mutator = id;
    }
    el<HTMLSelectElement>('hubRoute').onchange = (e) =>
      (el('hubAbyss').hidden = (e.target as HTMLSelectElement).value !== 'abyss');
    el('hubRandom').onclick = () => (el<HTMLInputElement>('hubSeed').value = seed());
    el('hubRun').onsubmit = (e) => {
      e.preventDefault();
      const direct = el<HTMLSelectElement>('hubRoute').value === 'abyss',
        ids = Array.from(
          el('hubMutators').querySelectorAll<HTMLInputElement>('input:checked'),
          (i) => i.value,
        );
      close();
      c.startRoguelike(el<HTMLInputElement>('hubSeed').value.trim() || seed(), {
        large: true,
        chooseKit: true,
        direct,
        biomeId: direct ? biome.value || undefined : undefined,
        mutatorIds: direct && ids.length ? ids : undefined,
      });
    };
    const showcaseSelect = el<HTMLSelectElement>('preset');
    for (const entry of SHOWCASES) {
      const option = new Option(term(entry.title), String(entry.id));
      const button = btn('hubLabs', term(entry.title), () => c.loadPreset(entry.id));
      const tag = document.createElement('small');
      tag.textContent = term(entry.tag);
      button.classList.add('showcase-choice');
      button.append(tag);
      showcaseSelect.add(option);
    }
    const recommended = btn('hubRecommend', t('推荐演示 · 隔墙导热'), () => c.loadPreset(12));
    recommended.id = 'hubRecommendedShowcase';
    [t('空白画布'), t('水油分层'), t('岩浆与冷凝'), t('金属与水导电'), t('酸蚀试验')].forEach((name, i) =>
      btn('hubLabs', name, () => c.loadPreset(i)),
    );
    btn('hubLabs', t('隔墙导热实验'), () => c.loadPreset(10));
    btn('hubLabs', t('风场绕流实验'), () => c.loadPreset(11));
    el('hubResume').onclick = c.resume;
    dismissOnBackdrop(el('hubPauseLayer'), c.resume);
    el('hubRestart').onclick = c.restart;
    el('hubHome').onclick = c.home;
    el('hubPause').onclick = c.pause;
    el<HTMLInputElement>('hubVolume').oninput = (e) => {
      const v = (e.target as HTMLInputElement).valueAsNumber / 100;
      this.setVolume(v);
      c.volume(v);
    };
    el('hubDrawerToggle').onclick = () => this.setDrawer(!this.drawerOpen);
    el('hubDrawerClose').onclick = () => this.setDrawer(false);
    for (const [id, label] of inks) {
      const b = btn('hubInks', label, () => {
        this.tool = 'material';
        this.material = id;
        this.syncBrush();
      });
      b.dataset.ink = String(id);
      b.style.setProperty('--sw', cssColor(id));
    }
    for (const [id, label] of enemies) {
      const b = btn('hubEnemies', label, () => {
        this.tool = 'enemy';
        this.enemy = id;
        this.syncBrush();
      });
      b.dataset.enemy = id;
    }
    el<HTMLInputElement>('hubRadius').oninput = (e) => {
      this.radius = (e.target as HTMLInputElement).valueAsNumber;
      el('hubRadiusText').textContent = this.radius + ' px';
    };
    el<HTMLInputElement>('hubElite').onchange = (e) =>
      (this.elite = (e.target as HTMLInputElement).checked);
    el('hubDeathSeed').onclick = async () => {
      if (!this.report) return;
      try {
        await navigator.clipboard.writeText(this.report.seed);
        el('hubDeathSeed').textContent = '已复制种子';
      } catch {
        const r = document.createRange();
        r.selectNodeContents(el('hubDeathSeedText'));
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(r);
        el('hubDeathSeed').textContent = '已选中种子，可手动复制';
      }
    };
    el('hubDeathRetry').onclick = c.restart;
    el('hubDeathFresh').onclick = c.freshRun;
    el('hubDeathHome').onclick = c.home;
    for (const id of ['hubPauseLayer', 'hubDeath']) {
      const dialog = el(id);
      dialog.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab') return;
        const nodes = Array.from(
          dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]'),
        ).filter(n => n.getClientRects().length);
        if (e.shiftKey && (document.activeElement === nodes[0] || document.activeElement?.id === 'hubDeathTitle')) {
          e.preventDefault();
          nodes.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
          e.preventDefault();
          nodes[0]?.focus();
        }
      });
    }
    this.setVolume(0.48);
    this.setRecords(0, 0);
    this.syncBrush();
    this.setMutators([]);
    this.selectPage('run');
    this.setMode('MENU');
  }
  private syncBrush() {
    for (const b of el('hubInks').querySelectorAll('button'))
      checked(b, this.tool === 'material' && Number(b.dataset.ink) === this.material);
    for (const b of el('hubEnemies').querySelectorAll('button'))
      checked(b, this.tool === 'enemy' && b.dataset.enemy === this.enemy);
  }
  private selectPage(page: string) {
    this.page = page;
    for (const b of el('hubCards').querySelectorAll('button')) checked(b, b.dataset.page === page);
    el('hubRun').hidden = page !== 'run';
    el('hubLabs').hidden = page !== 'sandbox';
    el('hubTrials').hidden = page !== 'puzzle';
    el('labMenu').hidden = page !== 'counterfactual';
    if (page === 'puzzle') {
      const stars = puzzleStars();
      el('hubTrials').replaceChildren();
      for (const l of PUZZLE_LEVELS) {
        const n = Math.min(3, Math.max(0, Number(stars[l.id]) || 0)) | 0,
          b = btn('hubTrials', String(l.id).padStart(2, '0') + ' · ' + term(l.title), () =>
            this.c.loadPuzzle(l.id),
          );
        const sub = document.createElement('small');
        sub.textContent = term(l.mechanic) + ' · ' + '★'.repeat(n) + '☆'.repeat(3 - n);
        b.append(sub);
      }
    }
  }
  setMode(mode: string) {
    this.mode = mode;
    if (mode !== 'ROGUELIKE') document.body.classList.remove('daily-run');
    document.body.dataset.mode = mode;
    el('modeHub').hidden = mode !== 'MENU';
    el('playhead').hidden = mode === 'MENU';
    el('hubDrawerToggle').hidden = mode !== 'ROGUELIKE';
    el('hubModeLabel').textContent =
      ({ ROGUELIKE: t('地下探险'), PUZZLE: t('炼金谜题'), SANDBOX: t('上帝沙盒') } as Record<string, string>)[
        mode
      ] || '';
    const utility = el<HTMLDialogElement>('hubUtilityPanel');
    if (utility.open) utility.close();
    if (mode === 'MENU') {
      this.selectPage(this.page);
      window.dispatchEvent(new Event('cinder:menu-entry'));
    }
  }
  setPaused(open: boolean) {
    el('hubPauseLayer').hidden = !open;
    if (open) el('hubResume').focus();
  }
  setVolume(v: number) {
    const n = Math.round(v * 100);
    el<HTMLInputElement>('hubVolume').value = String(n);
    el('hubVolumeText').textContent = n + '%';
  }
  setDebug(v: boolean) {
    document.body.classList.toggle('debug-open', v);
  }
  setDrawer(open: boolean) {
    open = open && this.mode === 'ROGUELIKE';
    if (this.drawerOpen === open) return;
    this.drawerOpen = open;
    el('hubDrawer').hidden = !open;
    this.c.drawer?.(open);
  }
  setSandboxed(on: boolean) {
    el('hubTainted').hidden = !on;
  }
  setMutators(ids: readonly string[]) {
    for (const b of el('hubLiveMutators').querySelectorAll('button'))
      checked(b, ids.includes(b.dataset.mutator!));
  }
  setRecords(depth: number, wins: number) {
    el('hubRecords').textContent = english ? 'Abyss ' + (depth || '—') + ' · Clean wins ' + wins :
      '最深深渊 ' + (depth || '—') + ' 层 · 纯净通关 ' + wins + ' 次';
  }
  setDeath(r: ReturnType<DungeonLab['accidentReport']> | null) {
    this.report = r;
    el('hubDeath').hidden = !r;
    if (!r) return;
    this.setDrawer(false);
    el('hubDeathEpitaph').textContent = r.epitaph;
    el('hubDeathCause').textContent = deathCause(r.causalChain, r.cause, english);
    el('hubDeathBiome').textContent =
      (r.floor >= 5 ? 'ABYSS ' + r.floor : 'DEPTH ' + r.floor + '/4') +
      ' · ' +
      r.biome +
      (r.mutators.length ? ' [' + r.mutators.join(' / ') + ']' : '') +
      (r.isSandboxed ? ' [SANDBOXED]' : '');
    el('hubDeathStats').textContent =
      t('耗时 ') +
      Math.floor(r.seconds / 60) +
      ' 分 ' +
      (r.seconds % 60) +
      ' 秒 · 金币 ' +
      r.gold +
      t(' · 击杀 ') +
      r.kills +
      t(' · 环境击杀 ') +
      r.envKills +
      '（' +
      Math.round(r.envRatio * 100) +
      '%） · 拆家击杀 ' +
      r.breachKills +
      '（' +
      Math.round(r.breachRatio * 100) +
      '%）';
    el('hubDeathSeedText').textContent = r.seed;
    el('hubDeathSeed').textContent = '复制种子';
    const root = el('hubDeath');
    root.scrollTop = root.firstElementChild!.scrollTop = 0;
    root.querySelector<HTMLElement>('.incident-details')!.scrollTop = 0;
    el('hubDeathTitle').focus({ preventScroll: true });
  }
}
