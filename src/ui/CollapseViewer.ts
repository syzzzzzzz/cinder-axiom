import { sfxBuffer } from '../audio/SfxMaterials';
import { CollapseLab, HEIGHT, WIDTH, type LabCheckpoint } from '../game/CollapseLab';
import { paintChamber } from './CollapseVista';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cut = byId<HTMLButtonElement>('cut'), brace = byId<HTMLButtonElement>('brace');
const pause = byId<HTMLButtonElement>('pause'), resume = byId<HTMLButtonElement>('resume');
const sound = byId<HTMLButtonElement>('sound'), report = byId('report');
const canvas = document.querySelector('canvas')!;
const ctx = canvas.getContext('2d')!;
const values = ['state', 'tick', 'drop', 'splash', 'settle', 'water'].map(id => byId(id));
const key = 'cinder-collapse-lab-checkpoint-v1';
let lab = new CollapseLab(), mark: LabCheckpoint | undefined;
try {
  const value = localStorage.getItem(key);
  if (value) {
    const candidate: LabCheckpoint = JSON.parse(value);
    if (CollapseLab.resume(candidate).structures.support?.warningCount) mark = candidate;
  }
} catch { /* Storage permissions and stale data must not stop the demo. */ }
let compare: { drop: number | null; wet?: number; settle: number | null } | undefined;
let played = 0, paused = false, cutMade = false;
let clock = 0, carry = 0;
let audio: AudioContext | undefined;
let audible = false;

function stats() {
  return { drop: lab.extractionTick, wet: lab.cues.find(c => c.kind === 'splash')?.tick, settle: lab.settledTick };
}
function show() {
  const warning = lab.structures.support?.warningCount;
  const s = stats(), w = lab.simulation.world;
  const status = warning ? '应力预警' : s.settle ? '结构落定' : s.wet ? '刚体入水' : s.drop ? '自由坠落' : '结构稳定';
  const water = lab.waterCount() + ' / ' + lab.initialWater;
  const text = [status, String(lab.tick), s.drop ?? '–', s.wet ?? '–', s.settle ?? '–', water];
  values.forEach((node, i) => { node.textContent = String(text[i]); });
  cut.disabled = cutMade;
  brace.disabled = !warning || lab.extractionTick !== null;
  resume.disabled = !mark;
  paintChamber(ctx, w, lab, WIDTH, HEIGHT, canvas.width / WIDTH);
}
function playCues() {
  while (played < lab.cues.length) {
    const cue = lab.cues[played++];
    if (!audible || !audio || audio.state !== 'running') continue;
    const source = audio.createBufferSource(), gain = audio.createGain(), pan = audio.createStereoPanner();
    source.buffer = sfxBuffer(audio, cue.kind, Math.round(cue.strength * 1000));
    gain.gain.value = cue.kind === 'splash' ? .35 : .22;
    pan.pan.value = (cue.x / WIDTH - .5) * .9;
    source.connect(gain).connect(pan).connect(audio.destination);
    source.addEventListener('ended', () => {
      source.disconnect(); gain.disconnect(); pan.disconnect();
    }, { once: true });
    source.start();
  }
}
function replayMessage() {
  if (!compare || !lab.settledTick) return;
  const s = stats(), same = s.drop === compare.drop && s.wet === compare.wet && s.settle === compare.settle;
  report.textContent = same ?
    '对照一致：脱落、入水和落定均发生在同一模拟步。续跑来自输入重放，不是世界快照。' :
    '对照不同：本次输入有变化，或本轮与原轨迹不一致。';
  compare = undefined;
}
function frame(now: number) {
  const warning = lab.structures.support?.warningCount;
  // Slow presentation around the fracture and splash, never change the fixed simulation step.
  const falling = lab.extractionTick !== null && lab.settledTick === null;
  const speed = warning && lab.extractionTick === null ? .24 : falling ? .38 : 1;
  carry += Math.min(5, (now - (clock || now)) / (1000 / 60)) * speed; clock = now;
  if (paused || !cutMade) carry = 0;
  while (carry >= 1) {
    carry--;
    lab.step();
    if (!mark && lab.structures.support?.warningCount) {
      mark = lab.checkpoint();
      try { localStorage.setItem(key, JSON.stringify(mark)); } catch { /* The in-memory copy still works. */ }
    }
  }
  playCues(); show(); replayMessage();
  requestAnimationFrame(frame);
}
cut.onclick = () => {
  if (!lab.apply('cut')) return;
  cutMade = true;
  report.textContent = '裂纹出现后可补撑；不补撑则继续坠落。';
};
brace.onclick = () => {
  if (!lab.apply('brace')) return;
  report.textContent = '已补撑。求解器会在释放前重新核对承重路径。';
};
resume.onclick = () => {
  if (!mark) return;
  compare = lab.settledTick ? stats() : undefined;
  lab = CollapseLab.resume(mark); cutMade = true;
  played = lab.cues.length;
  report.textContent = '已重放到裂纹检查点；同样的后续输入应产生同样的结果。';
};
pause.onclick = () => {
  paused = !paused;
  pause.setAttribute('aria-pressed', String(paused));
  pause.textContent = paused ? '继续' : '暂停';
};
sound.onclick = async () => {
  if (audible) audible = false;
  else {
    try { audio ??= new AudioContext(); await audio.resume(); audible = audio.state === 'running'; }
    catch { audible = false; }
  }
  sound.setAttribute('aria-pressed', String(audible));
  sound.textContent = audible ? '关闭声音' : '开启声音';
};
byId('reset').onclick = () => {
  lab = new CollapseLab(); mark = undefined; compare = undefined; played = 0; cutMade = false;
  try { localStorage.removeItem(key); } catch { /* No persistence available. */ }
  paused = false; pause.setAttribute('aria-pressed', 'false'); pause.textContent = '暂停';
  report.textContent = '重新待命。先切断承重柱，再选择观察坍塌或补撑。';
};
requestAnimationFrame(frame);
