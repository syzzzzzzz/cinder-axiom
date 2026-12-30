import { FlightFeedback } from './FlightFeedback';
import { line } from '../i18n/Expedition';
import { rigLabel } from '../i18n/rig';
import { t, term } from '../i18n/messages';
import { rigCharge, RIG_CAPACITY } from '../gameplay/RigEnergy';
import './living-resources.css';
import { BELT_SIZE } from '../gameplay/WandBelt';
import { WandProgramEditor } from './WandProgramEditor';
import { ALL_PROJECTILES, ROLE_MODS, castDelayTicks, wandSpread } from '../gameplay/WandCatalog';
import { WandInspector } from './WandInspector';
import { updateWandWarning } from './WandWarning';
import { AMPS, type Amp } from '../gameplay/WandChains';
import type { RoguelikeRun } from '../gameplay/RoguelikeRun';
import { WizardLab } from '../gameplay/WizardLab';
import { MODIFIERS, MODIFIER_NAMES, PROJECTILE_NAMES } from '../gameplay/Wands';
import { get } from './HUD';

function say(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}
function addOptions<K extends string>(
  el: HTMLSelectElement,
  choices: readonly K[],
  labels: Record<K, string>,
) {
  for (const k of choices) {
    const opt = document.createElement('option');
    opt.value = k;
    opt.textContent = term(labels[k]);
    el.append(opt);
  }
}

export class WizardHUD {
  private readonly inspector: WandInspector;
  private readonly program: WandProgramEditor;
  private run: RoguelikeRun | null = null;
  private readonly panel = get('wizardHUD');
  private readonly console = get('wandConsole');
  private readonly touch = get('touchWizard');
  private readonly modifiers = get<HTMLSelectElement>('modSlot');
  private readonly projectiles = get<HTMLSelectElement>('spellSlot');
  private readonly amp = document.createElement('select');
  private readonly ampLabel = document.createElement('label');
  private readonly stats = get('wandStats');
  private readonly target = get('dummyStatus');
  private readonly message = get('wizardMessage');
  private readonly hp = get<HTMLMeterElement>('playerHp');
  private readonly energyLabel = get('energyLabel');
  private readonly wound = get('recoverableWound');
  private readonly armor = get('outerArmor');
  private readonly pressure = get<HTMLMeterElement>('playerPressure');
  private readonly flight = new FlightFeedback(get('flightCue'));
  private readonly brittle = get('brittleCue');
  private readonly heat = get<HTMLMeterElement>('rigHeat');
  private readonly stamina = get<HTMLMeterElement>('playerStamina');
  private readonly mana = get<HTMLMeterElement>('playerMana');
  private readonly death = get('death');
  private readonly cause = get('deathCause');
  private readonly hpText = get('hpText');
  private readonly staminaText = get('staminaText');
  private readonly manaText = get('manaText');
  private readonly wet = get('wetHud');
  private readonly oil = get('oilHud');
  private readonly acid = get('acidHud');
  private readonly fire = get('fireHud');
  private readonly paint = get<HTMLButtonElement>('paintMode');
  private readonly buttons: HTMLButtonElement[] = [];
  constructor(
    private lab: WizardLab,
    private readonly reset: () => void,
    private readonly resume: () => void,
  ) {
    addOptions(this.modifiers, [...MODIFIERS, 'OIL_PRIMER', ...ROLE_MODS], MODIFIER_NAMES);
    addOptions(this.projectiles, ALL_PROJECTILES, PROJECTILE_NAMES);
    this.amp.id = 'ampSlot';
    this.ampLabel.htmlFor = this.amp.id;
    this.ampLabel.textContent = t('③ 增幅');
    this.projectiles.after(this.ampLabel, this.amp);
    addOptions(this.amp, Object.keys(AMPS) as Amp[], AMPS);
    const row = get('wandSlots');
    for (let i = 0; i < BELT_SIZE; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.onclick = () => this.select(i);
      row.append(b);
      this.buttons.push(b);
    }
    this.inspector = new WandInspector(lab.wands,row,this.console);
    this.program = new WandProgramEditor(() => this.lab.wands, () => this.sync());
    this.console.append(this.program.box);
    const equip = () => {
      const m = this.modifiers.value,
        p = this.projectiles.value,
        i = this.lab.wands.selected;
      if (this.run) this.run.equip(this.lab.wands, i, m, p, this.amp.value);
      else this.lab.wands.configure(i, m, p);
      this.sync();
    };
    this.amp.onchange = this.modifiers.onchange = equip;
    this.projectiles.onchange = equip;
    this.paint.onclick = () => {
      this.setPaint(!this.lab.paint);
    };
    get<HTMLButtonElement>('respawn').onclick = reset;
    for (const b of this.touch.querySelectorAll<HTMLButtonElement>('button[data-move]')) {
      const move = b.dataset.move;
      if (move !== 'left' && move !== 'right' && move !== 'thrust') continue;
      b.onpointerdown = (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.resume();
        this.lab.input[move] = true;
      };
      b.onpointerup =
        b.onpointercancel =
        b.onlostpointercapture =
          () => {
            this.lab.input[move] = false;
          };
    }
    this.sync();
  }
  bind(lab: WizardLab) { this.lab = lab; this.inspector.bind(lab.wands); this.program.refresh(true); }
  setRun(run: RoguelikeRun | null) {
    this.run = run;
    this.sync();
  }
  setPaint(on: boolean) {
    this.lab.paint = on && !this.run;
    this.lab.resetCast();
    this.sync();
  }
  select(i: number) {
    if (i !== this.lab.wands.selected && this.lab.wands.slots[i]) this.lab.resetCast();
    this.lab.wands.select(i);
    this.sync();
  }
  visible(on: boolean) {
    this.inspector.visible(on);
    this.panel.hidden = this.console.hidden = this.touch.hidden = !on;
    if (!on) this.death.hidden = true;
  }
  sync() {
    const lab = this.lab,
      w = lab.wands,
      slot = w.slots[w.selected];
    this.program.show(this.run?.state === 'rest' && !slot.rig);
    this.ampLabel.hidden = this.amp.hidden = !this.run;
    const triggerLabel = this.modifiers.labels?.[0], carrierLabel = this.projectiles.labels?.[0];
    if (triggerLabel) say(triggerLabel, this.run ? t('① 触发') : t('修饰符'));
    if (carrierLabel) say(carrierLabel, this.run ? t('② 载体') : t('投射物'));
    this.amp.value = slot.amplifier;
    this.amp.disabled = this.run?.state !== 'rest';
    for (const o of this.amp.options) o.disabled = !this.run?.amplifiers.includes(o.value as Amp);
    this.modifiers.value = slot.modifier;
    this.projectiles.value = slot.projectile;
    const equipped = this.run === null || this.run.state === 'rest';
    this.modifiers.disabled = this.projectiles.disabled = !equipped;
    for (const o of this.modifiers.options)
      o.disabled = this.run ? !this.run.modifiers.includes(o.value as typeof slot.modifier)
        : !MODIFIERS.some(id => id === o.value);
    for (const o of this.projectiles.options)
      o.disabled = this.run ? !this.run.projectiles.includes(o.value as typeof slot.projectile)
        : o.value === 'WATER_FLASK';
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i],
        a = w.slots[i];
      b.hidden = !a && (!this.run || !!slot.rig);
      if (!a) {
        b.title = t('拾取新法杖后装入这里');
        b.setAttribute('aria-pressed', 'false');
        continue;
      }
      b.setAttribute('aria-pressed', String(i === w.selected));
      b.title = a.rig ? rigLabel(a.rig, a.name) + t(' · 电容 ') + RIG_CAPACITY + t(' · 入水冷却') :
        MODIFIER_NAMES[a.modifier] +
        ' ＋ ' +
        PROJECTILE_NAMES[a.projectile] +
        (this.run ? ' → ' + AMPS[a.amplifier] : '') +
        t('｜施放 ') +
        castDelayTicks(a) +
        t(' 帧，充能 ') +
        a.rechargeTime +
        t(' 帧，法力 ') +
        a.manaMax +
        t('，回魔 ') +
        a.manaRegen +
        t('/秒，散射 ') +
        wandSpread(a) +
        '°';
    }
    say(
      this.stats,
      slot.rig ? t('耗能 ') + w.manaCost() + t(' · 借火热 / 导电充能 · 液体散热') : t('耗魔 ') +
        w.manaCost() +
        t(' · 施放 ') +
        castDelayTicks(slot) +
        t(' 帧 · 充能 ') +
        (slot.amplifier === 'BLOOD' ? Math.ceil(slot.rechargeTime / 2) : slot.rechargeTime) +
        t(' 帧 · 回魔 ') +
        slot.manaRegen +
        t('/秒 · 散射 ') +
        wandSpread(slot) +
        '°',
    );
    this.paint.setAttribute('aria-pressed', String(lab.paint));
    say(this.paint, lab.paint ? t('切回法杖') : t('切到画笔'));
    this.update();
  }
  private stain(el: HTMLElement, label: string, value: number) {
    el.hidden = value <= 0;
    say(el, label + ' ' + Math.max(1, Math.round(value)) + '%');
  }
  private stat(meter: HTMLMeterElement, out: HTMLElement, n: number, max: number, label?: string) {
    n = Math.max(0, Math.round(n));
    if (meter.max !== max) meter.max = max;
    if (meter.value !== n) meter.value = n;
    say(out, label ?? String(n));
  }
  update() {
    const { player, target, wands } = this.lab,
      slot = wands.slots[wands.selected];
    this.inspector.update(this.run?.state === 'rest' && !slot.rig);
    this.buttons.forEach((b,i) => {
      const wand = wands.slots[i];
      const hidden = !wand && (!this.run || !!slot.rig);
      if (b.hidden !== hidden) b.hidden = hidden;
      const selected = String(i === wands.selected);
      if (b.getAttribute('aria-pressed') !== selected) b.setAttribute('aria-pressed', selected);
      updateWandWarning(b, wand, i);
      const count = wand?.infusion?.remaining;
      const text=count ? t('灌注 ×')+count : '';
      if (b.dataset.infusion !== text) b.dataset.infusion=text;
    });
    this.panel.dataset.x = player.x.toFixed(1);
    this.panel.dataset.y = player.y.toFixed(1);
    this.panel.dataset.casts = String(wands.casts);
    const live = this.run !== null, rig = !!slot.rig, r = player.resources;
    this.panel.dataset.living = String(live);
    this.panel.dataset.breath = live && r.breath < .36 ? 'low' : '';
    this.stat(this.hp, this.hpText, player.hp, player.maxHp,
      live ? Math.ceil(player.hp) + '/' + player.maxHp : undefined);
    if (live) {
      this.hp.title = t('生命 ') + this.hpText.textContent + t(' · 可抢救 ') + Math.ceil(r.wound) +
        t(' · 水膜 ') + Math.ceil(r.film) + t(' · 铁壳 ') + Math.ceil(r.shell);
    }
    this.wound.style.left = (player.hp / player.maxHp * 100) + '%';
    this.wound.style.width = (r.wound / player.maxHp * 100) + '%';
    this.armor.style.width = Math.min(100, (r.film + r.shell) / 34 * 100) + '%';
    this.armor.dataset.shell = String(r.shell > 0);
    this.flight.update(live && !player.grounded && this.lab.input.thrust,
      player.stamina, r.pressure);
    this.brittle.hidden = !live || !player.stains.brittleTicks;
    if (!this.brittle.hidden) say(this.brittle, line('脆化 · 避免高坠', 'Brittle · avoid long falls'));
    this.pressure.hidden = !live;
    this.pressure.value = Math.round(r.pressure);
    this.pressure.title = t('气压囊 ') + this.pressure.value + t('% · 蒸汽与上升风补充');
    this.heat.hidden = !rig;
    this.heat.value = Math.round(slot.heat ?? 0);
    this.heat.title = t('热容 ') + this.heat.value + '%' + (slot.overheated ? t(' · 过载停机') : '');
    say(this.energyLabel, rig ? t('蓄能') : t('法力'));
    this.stat(this.stamina, this.staminaText, player.stamina, player.staminaMax);
    const energy = rig ? rigCharge(slot) : slot.mana;
    const energyLabel = rig ? Math.round(energy) + '·' + this.heat.value + '%' : undefined;
    this.stat(this.mana, this.manaText, energy, rig ? RIG_CAPACITY : slot.manaMax, energyLabel);
    this.stain(this.wet, t('湿'), player.stains.wet);
    this.stain(this.oil, t('油'), player.stains.oiled);
    this.stain(this.acid, t('酸'), player.stains.corroded);
    this.stain(this.fire, t('火'), player.stains.burning);
    say(
      this.target,
      target.hp > 0
        ? t('试炼靶 ') +
            Math.ceil(target.hp) +
            t(' HP · 湿 ') +
            Math.round(target.wet) +
            '%' +
            (target.lastHit ? ' · ' + target.lastHit : '')
        : t('试炼靶已击倒'),
    );
    say(
      this.message,
      player.cursedVulnerable ? t('诅咒易伤 ×2 · ') + Math.ceil(player.cursedVulnerable / 60) + 's' :
      player.stains.stunTicks
        ? t('电击麻痹')
        : this.lab.paint
          ? t('画笔模式')
          : player.stains.burning > 0
            ? t('着火了，找水池！')
            : '',
    );
    this.death.hidden = this.panel.hidden || !!this.run || !player.dead;
    if (player.dead) say(this.cause, t('伤害来源：') + (player.lastDamageSource || t('未知')));
  }
}
