import { AudioMixer, audioMixer } from '../audio/AudioMixer';
import { mountCuePicker, type CueActions } from './MusicCuePicker';
const readouts=new Set<HTMLElement>();
let readout='';
const titles:Record<string,string>={mines:'矿道战歌',frozen_crystal:'霜晶回声',
  boss_crucible:'炼金聚合炉心',sanctum:'圣山休整'};
export function setAudioReadout(trackName:string,bpm:number,layer:number|string,source:string, cueTitle?:string){
  const level=typeof layer==='number' ? 'L'+Math.max(0,Math.min(3,Math.round(layer))) : layer;
  const tempo=Number.isFinite(bpm)?Math.round(bpm):'—';
  const next=(cueTitle??titles[trackName]??trackName)+' · '+tempo+' BPM · '+level+' · '+source;
  if(readout===next)return;
  readout=next;for(const e of readouts)e.textContent=next;
}
/** Same state store for menu, play HUD and pause. Keyboard mute is owned by GameApp. */
export function bindAudioControls(m: AudioMixer = audioMixer, cues?: CueActions): () => void {
  const abort = new AbortController(),
    { signal } = abort;
  const mounts = [...document.querySelectorAll<HTMLElement>('[data-audio-controls]')];
  const sync: (() => void)[] = [];
  for (const host of mounts) {
    const id = host.dataset.audioControls!;
    const panel = document.createElement('div');
    panel.className = 'mix-panel';
    const info=document.createElement('output');
    info.dataset.audioReadout=id;info.setAttribute('aria-label','当前背景音乐');
    info.textContent=readout || '等待播放 · Synth Engine';
    readouts.add(info);panel.append(info);
    for (const [name, label] of [
      ['master','主音量'],
      ['bgm', '背景音乐'],
      ['sfx', '环境与音效'],
    ] as const) {
      const row = document.createElement('label'),
        input = document.createElement('input'),
        out = document.createElement('output');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.id = 'mix-' + id + '-' + name;
      row.htmlFor = input.id;
      out.htmlFor.add(input.id);
      row.append(label, out, input);
      panel.append(row);
      input.addEventListener(
        'input',
        () => {
          void m.unlock();
          if (name === 'master') m.setMasterVolume(input.valueAsNumber / 100);
          else if (name === 'bgm') m.setBgmVolume(input.valueAsNumber / 100);
          else m.setSfxVolume(input.valueAsNumber / 100);
        },
        { signal },
      );
      sync.push(() => {
        const val=name==='master'?m.masterVolume:name==='bgm'?m.bgmVolume:m.sfxVolume;
        input.value = String(Math.round(val * 100));
        out.value = input.value + '%';
      });
    }
    const mute = document.createElement('button');
    mute.type = 'button';
    panel.append(mute);
    mute.addEventListener(
      'click',
      () => {
        void m.unlock();
        m.setMuted(!m.muted);
      },
      { signal },
    );
    sync.push(() => {
      mute.setAttribute('aria-pressed', String(m.muted));
      mute.textContent = m.muted ? '取消静音 · M' : '全部静音 · M';
    });
    if (cues && id !== 'hud') mountCuePicker(panel, id, cues, signal);
    host.append(panel);
  }
  for (const [id, out] of [
    ['volume', 'volumeValue'],
    ['hubVolume', 'hubVolumeText'],
  ]) {
    const el = document.getElementById(id) as HTMLInputElement | null,
      value = document.getElementById(out);
    if (el) {
      el.addEventListener(
        'input',
        () => {
          void m.unlock();
          m.setMasterVolume(el.valueAsNumber / 100);
        },
        { signal },
      );
      sync.push(() => {
        el.value = String(Math.round(m.masterVolume * 100));
        if (value) value.textContent = el.value + '%';
      });
    }
  }
  const legacy = document.getElementById('mute');
  if (legacy) {
    legacy.addEventListener(
      'click',
      () => {
        void m.unlock();
        m.setMuted(!m.muted);
      },
      { signal },
    );
    sync.push(() => {
      legacy.textContent = m.muted ? '取消静音' : '静音';
      legacy.setAttribute('aria-pressed', String(m.muted));
    });
  }
  const update = () => sync.forEach((f) => f());
  update();
  const unsub = m.subscribe(update);
  return () => {
    abort.abort();
    unsub();
    for (const h of mounts) {
      const info=h.querySelector<HTMLElement>('[data-audio-readout]');
      if(info) readouts.delete(info);
      h.querySelector('.mix-panel')?.remove();
    }
  };
}
