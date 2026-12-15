import { t, term } from '../i18n/messages';
import { AudioMixer, audioMixer } from '../audio/AudioMixer';
import './audio-tracks.css';
import { mountCuePicker, type CueActions } from './MusicCuePicker';
const readouts=new Set<HTMLElement>();
let readout='';
const titles:Record<string,string>={mines:t('矿道战歌'),frozen_crystal:t('霜晶回声'),
  boss_crucible:t('炼金聚合炉心'),sanctum:t('圣山休整')};
export function setAudioReadout(trackName:string,bpm:number,layer:number|string,source:string, cueTitle?:string){
  const level=typeof layer==='number' ? 'L'+Math.max(0,Math.min(3,Math.round(layer))) : layer;
  const tempo=Number.isFinite(bpm)?Math.round(bpm):'—';
  const next=term(cueTitle??titles[trackName]??trackName)+' · '+tempo+' BPM · '+level+' · '+source;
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
    info.dataset.audioReadout=id;info.setAttribute('aria-label',t('当前背景音乐'));
    info.textContent=readout || t('等待播放 · Synth Engine');
    readouts.add(info);panel.append(info);
    for (const [name, label] of [
      ['bgm', t('背景音乐')],
      ['sfx', t('物理与战斗音效')],
      ['ui', t('界面提示音')],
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
      const line = document.createElement('div'), toggle = document.createElement('button');
      line.className = 'mix-track';
      toggle.type = 'button';
      toggle.dataset.trackMute = name;
      toggle.setAttribute('aria-label', label + t('静音'));
      toggle.addEventListener('click', () => {
        void m.unlock();
        m.setTrackMuted(name, !m.trackMuted(name));
      }, { signal });
      line.append(row, toggle);
      panel.append(line);
      input.addEventListener(
        'input',
        () => {
          void m.unlock();
          m.setTrackVolume(name, input.valueAsNumber / 100);
        },
        { signal },
      );
      sync.push(() => {
        const val = m[`${name}Volume`], off = m.trackMuted(name);
        toggle.setAttribute('aria-pressed', String(off));
        toggle.textContent = off ? t('恢复') : t('静音');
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
      mute.textContent = m.muted ? t('取消静音 · M') : t('全部静音 · M');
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
  const music = document.getElementById('musicToggle');
  if (music) {
    music.addEventListener('click', () => m.setTrackMuted('bgm', !m.trackMuted('bgm')), { signal });
    sync.push(() => music.setAttribute('aria-pressed', String(!m.trackMuted('bgm'))));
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
      legacy.textContent = m.muted ? t('取消静音') : t('静音');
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
