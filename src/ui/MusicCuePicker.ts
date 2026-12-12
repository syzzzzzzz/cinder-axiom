export interface CueActions {
  getMusicLibrary(): readonly { id: string; title: string; zone: string; bpm: number }[];
  previewMusicCue(id: string): boolean | Promise<boolean>;
  returnToAutoMusic(): unknown;
}

const zoneNames: Record<string, string> = {
  MINES: '坍塌矿道', FLOODED: '水淹地牢', CORROSIVE: '酸蚀废墟', FOUNDRY: '炼金铸造厂',
  FROZEN_VAULT: '冰封储油库', CRYSTAL_HALL: '晶石镜厅', SANCTUM: '圣山', BOSS: '炉心', LAB: '实验室',
};

/** Built once when audio controls mount; changing a selection never starts playback by itself. */
export function mountCuePicker(panel: HTMLElement, id: string, actions: CueActions, signal: AbortSignal) {
  const list = actions.getMusicLibrary();
  const label = document.createElement('label');
  const select = document.createElement('select');
  const launch = document.createElement('button');
  const auto = document.createElement('button');
  const status = document.createElement('span');
  const box = document.createElement('div');
  const groups = new Map<string, HTMLOptGroupElement>();
  select.id = 'cue-select-' + id;
  select.dataset.cueSelect = id;
  label.htmlFor = select.id;
  label.textContent = '曲库 · ' + list.length + ' 首';
  for (const cue of list) {
    const region = zoneNames[cue.zone.toUpperCase()] ?? cue.zone;
    let group = groups.get(region);
    if (!group) {
      group = document.createElement('optgroup');
      group.label = region;
      groups.set(region, group);
      select.append(group);
    }
    group.append(new Option(cue.title + ' · ' + cue.bpm + ' BPM', cue.id));
  }
  box.className = 'cue-picker';
  launch.type = auto.type = 'button';
  launch.textContent = '试听';
  auto.textContent = '恢复自动配乐';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  let revision = 0;
  launch.addEventListener('click', async () => {
    const rev = ++revision;
    const option = select.selectedOptions[0];
    if (!option) return;
    let ok = false;
    try { ok = await actions.previewMusicCue(option.value); } catch { /* Keep UI usable on audio denial. */ }
    if (rev === revision) status.textContent = ok ? '试听：' + option.text : '未能开始试听，请再试一次';
  }, {signal});
  auto.addEventListener('click', () => {
    revision++;
    actions.returnToAutoMusic();
    status.textContent = '已恢复：配乐跟随场景';
  }, {signal});
  box.append(label, select, launch, auto, status);
  panel.append(box);
}
