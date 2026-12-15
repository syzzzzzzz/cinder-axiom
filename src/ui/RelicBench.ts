import { t, term } from '../i18n/messages';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { canBuild } from '../gameplay/DungeonRigging';
import { APPRENTICE_WAND } from '../gameplay/WandBelt';
import { AFFIX_NAMES } from '../gameplay/WandAffixes';
import { AMPS } from '../gameplay/WandChains';
import { MODIFIER_NAMES, PROJECTILE_NAMES } from '../gameplay/Wands';
import { control, node } from './WandInspector';
import { QUICK_PROGRAMS } from '../gameplay/WandProgram';
import { WandProgramEditor } from './WandProgramEditor';

export function renderRelicBench(mount: HTMLElement, d: DungeonLab, stop: () => void) {
  const { run, wizard } = d, w = wizard.wands;
  const list = w.slots.flatMap((slot, i) => slot.rig ? [] : [{ slot, i }]);
  if (!list.length) {
    mount.append(node('p', t('首层精英与密库会掉落带物理词缀的遗物；拾取后按 3 / 4 切换，在此改写。')));
    return;
  }
  const selector = node('select'), controls = node('section', '', 'relic-bench-controls'), hint = node('p');
  selector.setAttribute('aria-label', t('选择遗物法杖'));
  for (const { slot, i } of list) {
    const label = slot.affix && slot.name !== APPRENTICE_WAND ? AFFIX_NAMES[slot.affix] : term(slot.name);
    selector.add(new Option(String(i + 1) + ' · ' + label, String(i)));
  }
  if (list.some(q => q.i === w.selected)) selector.value = String(w.selected);
  const select = <K extends string>(id: string, source: readonly K[], labels: Record<K, string>) => {
    const n = node('select');
    n.setAttribute('aria-label', id);
    for (const key of source) n.add(new Option(labels[key], key));
    return n;
  };
  function draw() {
    const i = Number(selector.value), slot = w.slots[i];
    if (!slot || slot.rig || !canBuild(d)) return;
    const mod = select(t('遗物修饰'), run.modifiers, MODIFIER_NAMES);
    const shot = select(t('遗物载体'), run.projectiles, PROJECTILE_NAMES);
    const amp = select(t('遗物增幅'), run.amplifiers, AMPS);
    mod.value = slot.modifier; shot.value = slot.projectile; amp.value = slot.amplifier;
    const activate = () => {
      stop(); w.select(i);
    };
    const editor = new WandProgramEditor(() => w, () => {
      stop(); hint.textContent = t('序列法术已更新'); syncPresets();
    }, () => canBuild(d) && w.selected === i);
    editor.box.id = 'relic-program-editor';
    const offers = node('div', '', 'relic-bench-presets');
    const names = { arc: t('命中放电'), ember: t('延时落火') };
    for (const key of ['arc', 'ember'] as const) {
      const preset = control(names[key], () => {
        if (!canBuild(d) || !w.installProgram(i, QUICK_PROGRAMS[key])) return;
        activate();
        hint.textContent = t('已装入：') + names[key];
        syncPresets();
        editor.refresh(true);
      });
      preset.dataset.programPreset = key;
      offers.append(preset);
    }
    function syncPresets() {
      for (const b of offers.querySelectorAll('button')) {
        const k = b.dataset.programPreset === 'arc' ? 'arc' : 'ember';
        b.setAttribute('aria-pressed', String(w.slots[i]?.program?.join() === QUICK_PROGRAMS[k].join()));
      }
    }
    activate();
    editor.show(true);
    syncPresets();
    controls.replaceChildren(node('p', t('盐水导电；击破油罐后，可用火种点燃地上的油。')), offers, mod, shot, amp, control(t('应用三槽'), () => {
      if (!canBuild(d) || !run.equip(w, i, mod.value, shot.value, amp.value, true)) return;
      w.clearProgram(i);
      activate(); hint.textContent = t('三槽组装已应用，词缀保留'); syncPresets();
      editor.refresh(true);
    }), editor.box, hint);
  }
  selector.onchange = draw;
  mount.append(node('p', t('本区改写遗物；按 1 / 2 随时切回模块框架。')), selector, controls);
  draw();
}
