import { nearestChain, chainPrompt } from '../gameplay/events/MultiActChainRuntime';
import { abyssGate } from '../gameplay/bosses/AbyssBossVariants';
import { physicalBossDepth, crucibleDepth } from '../gameplay/PactProgression';
import { local } from '../lore/ClueChainRegistry';
import { t, term } from '../i18n/messages';
import { line } from '../i18n/Expedition';
import { mountainAction } from '../gameplay/HolyMountain';
import { nearestEvent, eventPrompt } from '../gameplay/events/RandomEventSolvers';
import { MobileFieldHUD } from './MobileFieldHUD';
import { isModular, nearbyStation } from '../gameplay/DungeonRigging';
import type { RiggingDock } from './RiggingDock';
import { control } from './WandInspector';
import { AscensionHUD } from './AscensionHUD';
import { canReselectStarter } from '../gameplay/DungeonLesson';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import { CrucibleHUD } from './CrucibleHUD';
import { GearComparison } from './GearComparison';
import { lootSlot } from '../gameplay/WandBelt';
import { ShrineForge } from './ShrineForge';
import { DungeonLab, DEFAULT_DUNGEON_SEED } from '../gameplay/DungeonLab';
import { MODIFIER_NAMES, PROJECTILE_NAMES } from '../gameplay/Wands';
import { AMPS } from '../gameplay/WandChains';
import { BIOMES, BIOME_IDS, type BiomeId } from '../gameplay/Biomes';
import { DepthPactOffer } from './DepthPactOffer';
import { BASE_MUTATOR_IDS as MUTATOR_IDS, MUTATOR_NAMES } from '../gameplay/Mutators';
import { Wayfinder } from './Wayfinder';
import { TacticalMap } from './TacticalMap';
import { get } from './HUD';
import { node } from './WandInspector';
import './shrine.css';

function say(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}
function option(el: HTMLSelectElement, value: string, label: string) {
  const o = document.createElement('option');
  o.value = value;
  o.textContent = term(label);
  el.append(o);
}
function mutations(ids: readonly string[]) {
  return ids.map((i) => term(MUTATOR_NAMES[i as keyof typeof MUTATOR_NAMES] || i));
}
export class DungeonHUD {
  private readonly mobile = new MobileFieldHUD();
  private readonly bar = get('dungeonBar');
  private readonly overlay = get('dungeonRest');
  readonly seed = get<HTMLInputElement>('runSeed');
  private readonly mode = get<HTMLSelectElement>('runMode');
  private readonly biome = get<HTMLSelectElement>('startingBiome');
  private readonly floor = get('floorLabel');
  private hall?: HTMLButtonElement;
  private readonly gradient = document.createElement('small');
  private readonly tally = get('runTally');
  private readonly portal = get<HTMLButtonElement>('portalHint');
  private readonly title = get('restTitle');
  private readonly note = get('restNote');
  private readonly grid = get('rewardGrid');
  private readonly pacts = new DepthPactOffer();
  private readonly equip = get('restEquip');
  private readonly end = get('finalWands');
  private readonly reroll = get<HTMLButtonElement>('rerollReward');
  private readonly onward = get<HTMLButtonElement>('descendFloor');
  private readonly replay = get<HTMLButtonElement>('replayRun');
  private readonly finish = get<HTMLButtonElement>('finishRun');
  private readonly abyss = get<HTMLButtonElement>('enterAbyss');
  private readonly console = get('wandConsole');
  private readonly home = this.console.parentElement!;
  private readonly anchor = this.console.nextElementSibling;
  private readonly mapCanvas = get<HTMLCanvasElement>('tacticalMap');
  private readonly wayfinder = new Wayfinder(get('stage'));
  private readonly mapDock = get('tacticalMapDock');
  private readonly map = new TacticalMap(this.mapCanvas);
  private readonly sandboxBadge = document.createElement('span');
  private mapped: DungeonLab['tower'] = null;
  private mapFrame = 0;
  private lastState = '';
  private current = false;
  private readonly core = new CrucibleHUD(get('stage'));
  private readonly comparison: GearComparison;
  private readonly ascension: AscensionHUD;
  private readonly forge: ShrineForge;
  private readonly tools = node('details');
  private readonly loading = node('dialog');
  private readonly footer = node('span');
  private readonly mountain: HTMLButtonElement;
  private shrineRig?: HTMLButtonElement;
  bind(lab: DungeonLab) { this.mobile.hide(); this.lab = lab; this.forge.bind(lab); this.lastState = ''; }
  constructor(
    private lab: DungeonLab,
    private readonly repaint: () => void,
    down: () => void,
    restart: (seed: string, repeat?: boolean) => void,
    enter: () => void,
    finish: () => void,
    abyss: () => void,
    jump: (depth: number, biomeId?: string, ids?: string[]) => void,
    stopInput: () => void,
    resume: () => void,
    private readonly pickedReward: (id: string) => void = () => {},
    private readonly rigging?: RiggingDock,
    openRigging: () => void = () => {},
    enterMountain: () => void = () => {},

  ) {
    this.gradient.id = 'depthGradientHUD';
    this.floor.after(this.gradient);
    this.ascension = new AscensionHUD(stopInput, resume);
    this.comparison = new GearComparison(this.overlay.parentElement!);
    this.forge = new ShrineForge(lab, this.equip, () => {
      this.updateActions();
      this.repaint();
    });
    this.tools.id = 'shrineExtras';
    this.tools.hidden = true;
    this.forge.box.before(this.tools);
    this.tools.append(node('summary', t('可选 · 商人 / 铁砧 / 法杖换装')), this.forge.box, this.equip);
    this.footer.setAttribute('role', 'status');
    this.reroll.before(this.footer);
    this.grid.after(this.pacts.root);
    this.shrineRig = control(t('圣山工坊 · 改装 / 图鉴 / 配方'), openRigging);
    this.shrineRig.id = 'shrineRigging';
    this.mountain = control(line('进入圣山 · 商店 / 圣泉', 'Explore shrine'), () => {
      if (this.lab.visitMountain()) enterMountain();
    });
    this.mountain.hidden = true;
    this.mountain.id = 'visitMountain';
    this.tools.before(this.shrineRig, this.mountain);
    this.shrineRig.hidden = true;
    this.loading.id = 'shrineLoading';
    this.loading.setAttribute('aria-label', t('正在下潜'));
    this.loading.oncancel = event => event.preventDefault();
    document.body.append(this.loading);
    this.sandboxBadge.id = 'runSandboxBadge';
    this.sandboxBadge.textContent = '[SANDBOXED]';
    this.sandboxBadge.hidden = true;
    this.mapDock.append(this.sandboxBadge);
    this.portal.onclick = enter;
    this.finish.onclick = finish;
    this.abyss.onclick = abyss;
    this.reroll.onclick = () => {
      if (this.lab.run.reroll()) this.refresh();
    };
    this.onward.onclick = () => {
      const run = this.lab.run;
      if (this.loading.open || !this.current || run.state !== 'rest') return;
      if (run.selected < 0) {
        this.tools.open = false;
        this.overlay.scrollTop = 0;
        this.grid.querySelector('button')?.focus({ preventScroll: true });
        return;
      }
      if (!matchMedia('(pointer: coarse), (max-height: 540px)').matches) return down();
      // Paint before the synchronous tower factory begins. Keep repeated taps off the next floor.
      const selection = run.choices;
      say(this.loading, t('正在生成第 ') + (run.floor + 1) + t(' 层 · ') + term(BIOMES[run.nextPlan().biomeId].name));
      this.loading.showModal();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        try {
          if (this.current && this.lab.run === run && run.choices === selection && run.state === 'rest') down();
        } finally {
          requestAnimationFrame(() => this.loading.close());
        }
      }));
    };
    this.replay.onclick = () => restart(this.lab.run.seed, true);
    get<HTMLButtonElement>('randomSeed').onclick = () => {
      const a = crypto.getRandomValues(new Uint32Array(1))[0];
      this.seed.value = 'CA-' + a.toString(36).toUpperCase();
      restart(this.readSeed());
    };
    this.seed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') restart(this.readSeed());
    });
    const extra = get('abyssOptions');
    this.mode.onchange = () => {
      extra.hidden = this.mode.value !== 'abyss' || !this.current;
    };
    option(this.biome, '', '随机生态');
    const jb = get<HTMLSelectElement>('jumpBiome'),
      jm = get<HTMLSelectElement>('jumpMutator');
    option(jb, '', '种子默认');
    option(jm, '', '种子默认');
    option(jm, 'none', t('无异变'));
    for (const id of BIOME_IDS) {
      option(this.biome, id, BIOMES[id].name);
      option(jb, id, BIOMES[id].name);
    }
    const checks = get('startingMutators');
    for (const id of MUTATOR_IDS) {
      const label = document.createElement('label'),
        box = document.createElement('input');
      box.type = 'checkbox';
      box.value = id;
      label.append(box, ' ' + term(MUTATOR_NAMES[id]));
      checks.append(label);
      option(jm, id, term(MUTATOR_NAMES[id]));
    }
    get('jumpBtn').onclick = () => {
      try {
        const depth = get<HTMLInputElement>('jumpDepth').valueAsNumber;
        jump(depth, jb.value || undefined, jm.value === 'none' ? [] : jm.value ? [jm.value] : undefined);
        say(get('jumpStatus'), t('已到 Depth ') + depth + ' · ' + this.lab.layout.title);
      } catch (e) {
        say(get('jumpStatus'), e instanceof Error ? e.message : String(e));
      }
    };
  }
  readSeed() {
    return this.seed.value.trim().slice(0, 48) || DEFAULT_DUNGEON_SEED;
  }
  readMode() {
    const direct = this.mode.value === 'abyss',
      biomeId = direct ? this.biome.value || undefined : undefined;
    const checked = direct
      ? Array.from(
          get('startingMutators').querySelectorAll<HTMLInputElement>('input:checked'),
          (e) => e.value,
        )
      : [];
    return { large: true as const, direct, biomeId, mutatorIds: checked.length ? checked : undefined };
  }
  visible(active: boolean) {
    this.current = active;
    if (!active) this.rigging?.update(false);
    this.bar.hidden = !active;
    this.mapDock.hidden = !active;
    get('abyssOptions').hidden = !active || this.mode.value !== 'abyss';
    document.body.classList.toggle('dungeon-hide', active);
    if (!active) {
      this.mobile.hide();
      this.wayfinder.hide();
      this.core.root.hidden = true;
      this.comparison.box.hidden = true;
      this.ascension.hide();
      this.forge.show(false);
      this.sandboxBadge.hidden = true;
      this.map.release();
      this.mapped = null;
      this.mapFrame = 0;
      this.overlay.hidden = true;
      this.portal.hidden = true;
      this.putConsole(false);
      this.lastState = '';
    }
  }
  private putConsole(inside: boolean) {
    if (inside && this.console.parentElement !== this.equip) this.equip.append(this.console);
    if (!inside && this.console.parentElement !== this.home)
      this.home.insertBefore(this.console, this.anchor);
  }
  update() {
    if (!this.current) return;
    this.wayfinder.update(this.lab);
    this.rigging?.update(true);
    this.sandboxBadge.hidden = !this.lab.run.isSandboxed;
    const hall = this.hall ??= this.bar.querySelector<HTMLButtonElement>('#reselectArchetype') ?? undefined;
    if (hall) hall.hidden = !canReselectStarter(this.lab);
    const r = this.lab.run,
      key = r.state,
      id = r.biomeId as BiomeId;
    if (this.lab.tower !== this.mapped) {
      this.mapped = this.lab.tower;
      const world = this.lab.sim.world;
      if (this.mapped) this.map.reset(this.mapped, world.width, world.height, world);
      this.mapFrame = 0;
    }
    this.mapDock.hidden = !this.mapped;
    if (this.mapped && this.mapFrame++ % 3 === 0)
      this.map.draw(this.lab.camera, this.lab.wizard.player.x + 3, this.lab.wizard.player.y + 6);
    const depth = r.floor > 4 ? 'ABYSS ' + r.floor : 'DEPTH ' + r.floor + '/4';
    const terms = mutations(r.mutatorIds);
    say(
      this.floor,
      depth +
        ' · ' +
        term(this.lab.boss || this.lab.tower?.native ? this.lab.layout.title :
          BIOMES[id]?.name || this.lab.layout.title) +
        (terms.length ? ' [' + terms.join(' / ') + ']' : ''),
    );
    const climate=this.lab.sim.world.depthGradient, player=this.lab.wizard.player;
    if(climate) {
      const y=Math.max(0,Math.min(climate.temperature.length-1,Math.floor(player.y+3)));
      const oxygen=Math.round(100*this.lab.sim.atmosphere.oxygenAt(player.x+3,y));
      const warning=oxygen<35?t(' · 缺氧！'):'';
      say(this.gradient,t('深度 ')+r.floor+t(' · 地温 ')+Math.round(climate.temperature[y])+t('°C · 氧 ')+oxygen
        +t('% · 压 ')+climate.pressure[y].toFixed(1)+' atm'+warning);
    } else say(this.gradient,'');
    this.mobile.update(this.lab);
    say(this.tally, t('金币 ') + r.gold + t(' · 击杀 ') + r.kills + t(' · 环境击杀 ') + r.envKills);
    const w=this.lab.wizard.wands;
    this.ascension.update(this.lab);
    const nearby = this.lab.gear.nearby;
    const comparisonSlot = nearby?.wand ? lootSlot(w) : w.selected;
    this.comparison.update(nearby, w.slots[comparisonSlot] ?? w.slots[w.selected], r.gold, w.slots.length);
    const bossPortal=this.lab.bossPortal;
    this.core.update(r.state==='playing' ? this.lab.boss?.snapshot() : undefined,bossPortal);
    const contract = this.lab.contract;
    const local = this.lab.nearContract && contract?.actionable;
    const vault = VaultScene.nearby(this.lab), station = nearbyStation(this.lab);
    const offer = mountainAction(this.lab);
    const chain=nearestChain(this.lab);
    const site = nearestEvent(this.lab);
    this.portal.hidden = !offer && !site && !chain && !bossPortal
       && !this.lab.overExit && this.lab.chestNearby < 0 &&
      !local && !vault && !station;
    say(
      this.portal,
      bossPortal ? r.floor === 4 ? t('接触炼金核心，选择去向 · E / ↓') : t('战后出口 · E / ↓') :
      this.lab.overExit
        ? r.floor === 4
          ? t('拾取炼金核心 · E / ↓')
          : this.lab.large && abyssGate(r) ? abyssGate(this.lab.run)
          : physicalBossDepth(r.floor) && this.lab.large ? t('进入法拉第牢笼 · E / ↓')
          : crucibleDepth(r.floor) && this.lab.large ? t('进入裂变圣堂 · E / ↓') : t('进入圣山 · E / ↓')
        : chain ? chainPrompt(this.lab,chain)+' · E' : site ? eventPrompt(this.lab, site) + ' · E'
        : local && contract
          ? contract.prompt + (['offered', 'ready'].includes(contract.state) ? ' · E / ↓' : '')
          : this.lab.chestNearby >= 0 ? t('打开宝箱 · E / ↓')
          : vault ? t('密库 · 布置样品') : station ? term(station.name) + t(' · 交互') : '',
    );
    if (nearby?.beacon || key === 'ascend') this.portal.hidden = true;
    if (this.lastState !== key) {
      this.lastState = key;
      this.refresh();
    }
  }
  private updateActions() {
    const r = this.lab.run;
    const selected = r.choices[r.selected], modular = isModular(this.lab);
    this.reroll.disabled = !!selected || r.gold < r.rerollCost;
    this.reroll.hidden = !!selected || modular;
    say(this.reroll, t('刷新 · ') + r.rerollCost + t(' 金'));
    say(this.footer, selected ? t('✓ 已领取 · ') + selected.title : t('免费奖励 · 三选一'));
    say(this.onward, selected ? t('进入第 ') + (r.floor + 1) + t(' 层 →') : t('↑ 选一份奖励'));
  }
  refresh() {
    if (!this.current) return;
    const r = this.lab.run,
      rest = r.state === 'rest',
      choice = r.state === 'choice',
      closed = r.state === 'playing' || r.state === 'dead' || r.state === 'ascend';
    if (r.state !== 'playing') this.core.root.hidden = true;
    if (rest && this.tools.hidden) {
      this.tools.open = !matchMedia('(pointer: coarse), (max-height: 540px)').matches;
      this.overlay.scrollTop = 0;
    }
    this.tools.hidden = this.footer.hidden = !rest;
    const modular = isModular(this.lab);
    this.mountain.hidden = !rest || !modular || r.expedition.mountain?.depth === r.floor;
    if (this.shrineRig) this.shrineRig.hidden = !rest || !modular;
    this.forge.show(rest && !modular);
    if (modular) this.tools.hidden = true;
    this.putConsole(rest && !modular);
    this.overlay.hidden = closed;
    this.reroll.hidden = this.onward.hidden = !rest;
    this.finish.hidden = this.abyss.hidden = !choice;
    this.replay.hidden = rest || closed || choice;
    this.equip.hidden = !rest || modular;
    this.end.hidden = rest || closed || choice;
    this.grid.replaceChildren();
    this.end.replaceChildren();
    this.pacts.update(r, () => this.refresh());
    if (!rest && !closed && !choice && r.isSandboxed) {
      const badge = document.createElement('strong');
      badge.textContent = '[SANDBOXED]';
      this.end.append(badge);
    }
    if (rest) {
      const next = r.nextPlan(),
        terms = mutations(next.mutatorIds);
      const preview =
        t('下一层：') +
        term(BIOMES[next.biomeId as BiomeId]?.name || t('未知')) +
        (terms.length ? ' · ' + terms.join(' / ') : t(' · 无异变')) +
        '。';
      say(this.title, r.selected < 0 ? t('圣山 · 免费奖励三选一') : t('圣山 · 已准备好下潜'));
      say(
        this.note,
        preview + (this.lab.wizard.wands.slots[0]?.rig ? t('熔炉重铸：生命上限 +8，恢复半条生命。') : '') +
          (r.selected < 0 ? t('点一张卡领取，无需购物或换装。') : t('可直接进入下一层。')),
      );
      for (const [i, choice] of r.choices.entries()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.disabled = r.selected >= 0;
        b.setAttribute('aria-pressed', String(r.selected === i));
        const benefit = choice.kind === 'part' ? t('收入零件箱') : choice.kind === 'spell' ? t('解锁 · 可换装') :
          choice.kind === 'perk' ? t('被动 · 自动生效') : t('强化当前杖');
        b.append(node('small', r.selected === i ? t('✓ 已领取') : benefit), choice.title);
        const details = document.createElement('span');
        details.textContent = choice.description;
        b.append(details);
        b.onclick = () => {
          if (this.lab.choose(i)) {
            this.pickedReward(choice.id);
            this.refresh();
          }
        };
        this.grid.append(b);
      }
      this.updateActions();
    } else if (choice) {
      const deep = r.floor >= 8;
      say(this.title, deep ? local('深渊已征服', 'Abyss conquered') : t('炉心已熄灭 · 选择去向'));
      say(this.finish, deep ? local('铭刻深渊并结算', 'Archive the abyss') :
        local('提取火种并升井结算', 'Ascend with the ember'));
      say(this.abyss, local('继续深入深渊', 'Continue deeper') + ' · Depth ' + (r.floor + 1));
      say(this.note, local('归档战绩，或保留本局装备继续深入。', 'Archive this run or descend with your build.'));
    } else if (!closed) {
      const v = r.summary(),
        m = Math.floor(v.seconds / 60),
        s = String(v.seconds % 60).padStart(2, '0');
      say(this.title, r.state === 'victory' ? t('携核心凯旋') : t('探险结束 · Depth ') + r.floor);
      say(
        this.note,
        t('耗时 ') +
          m +
          ':' +
          s +
          t(' · 种子 ') +
          v.seed +
          t(' · 击杀 ') +
          v.kills +
          t(' · 环境杀 ') +
          Math.round(v.envRatio * 100) +
          '%',
      );
      for (const [i, w] of this.lab.wizard.wands.slots.entries()) {
        const line = document.createElement('p');
        line.textContent =
          i +
          1 +
          ' ' +
          w.name +
          '：' +
          MODIFIER_NAMES[w.modifier] +
          ' → ' +
          PROJECTILE_NAMES[w.projectile] +
          ' → ' +
          AMPS[w.amplifier];
        this.end.append(line);
      }
    }
    this.repaint();
  }
}
