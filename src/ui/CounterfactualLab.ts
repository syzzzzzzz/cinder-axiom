import './counterfactual.css';

export type LabFactors = {
  thermal: boolean; blastWind: boolean; atmosphere: boolean; multiBounceGI: boolean; jfaAcceleration: boolean;
};
export type LabFactor = keyof LabFactors;
type Capabilities = { rc: boolean; jfa: boolean };
type Ports = {
  load(id: number, seed: string): void;
  apply(flags: LabFactors): void;
  split(active: boolean, fraction: number): void;
  capabilities(): Capabilities;
  restore?(): void;
  pulseWind?(): void;
  readSplit?(): { active: boolean; fraction: number };
  readFactors?(): LabFactors;
};

const cases = [
  { id: 12, title: '隔墙导热炉', tag: '热量如何穿过金属？' },
  { id: 18, title: '爆风传压与回燃舱', tag: '开左舱；右舱始终密闭。' },
  { id: 17, title: '90° 拐角与冰透镜光学台', tag: '比较拐角反弹光与透镜焦点。' },
  { id: 16, title: '稳态压测炉', tag: '持续供料，观察负载随时间变化。' },
] as const;
const fields: ReadonlyArray<[LabFactor, string]> = [
  ['thermal','热传导扩散'], ['blastWind','爆风向风场传压'], ['atmosphere','氧气与回燃'],
  ['multiBounceGI','多重反弹彩色 GI'], ['jfaAcceleration','JFA 距离场加速'],
];
const defaults = (): LabFactors => ({
  thermal: true, blastWind: true, atmosphere: true, multiBounceGI: true, jfaAcceleration: true,
});
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clamp = (v: number) => Math.max(0, Math.min(1,v));

/** Sandbox instrumentation, not a separate game mode. Only a fresh run changes world/seed. */
export class CounterfactualLab {
  private id: number | null = null;
  private seed = '7B';
  private loading = false;
  private splitOn = false;
  private fraction = 0.5;
  private flags = defaults();
  private syncKey = '';
  private readonly boxes = new Map<LabFactor, HTMLInputElement>();
  private readonly panel = el<HTMLDetailsElement>('cfPanel');
  private readonly select = el<HTMLSelectElement>('cfCaseSelect');
  private readonly splitBox = el<HTMLInputElement>('cfSplitOn');
  private readonly range = el<HTMLInputElement>('cfSplitRange');
  onConditionsChange?:()=>void;
  get active() { return this.id !== null; }

  constructor(private readonly ports: Ports) {
    for (const [index, fixture] of cases.entries()) {
      const b = document.createElement('button'), title = document.createElement('strong');
      const num = document.createElement('span'), tag = document.createElement('small');
      num.textContent = String(index+1).padStart(2,'0');
      title.textContent = fixture.title;
      tag.textContent = fixture.tag;
      b.type = 'button';
      b.dataset.cfCase = String(fixture.id);
      b.append(num,title,tag);
      b.onclick = () => this.enter(fixture.id,el<HTMLInputElement>('cfSeedInput').value);
      el('cfMenuCases').append(b);
      this.select.add(new Option(fixture.title,String(fixture.id)));
    }
    for (const [key, name] of fields) {
      const label = document.createElement('label'), input = document.createElement('input');
      label.className = 'cf-factor';
      input.type = 'checkbox';
      input.dataset.factor = key;
      label.append(input,document.createTextNode(name));
      el('cfFactors').append(label);
      this.boxes.set(key,input);
      input.onchange = () => this.setFactor(key,input.checked);
    }
    this.select.onchange = () => this.enter(Number(this.select.value),this.seed);
    this.splitBox.onchange = () => this.setSplit(this.splitBox.checked,this.fraction);
    this.range.oninput = () => this.setSplit(true,this.range.valueAsNumber/100);
    el('cfPulseWind').onclick = () => {
      if (this.id === 18) this.ports.pulseWind?.();
    };
    el('cfRerun').onclick = () => this.rerun();
    const small = window.matchMedia('(max-width: 760px)');
    const dock = () => {
      (small.matches ? el('cfMobileMount') : el('stage')).append(this.panel);
    };
    small.addEventListener('change',dock);
    dock();
  }

  enter(id: number = 12, seed = this.seed) {
    if (!cases.some(c => c.id === id)) throw new RangeError('未知的对照实验');
    const fresh = !this.active;
    this.seed = String(seed).trim().slice(0,48) || '7B';
    this.id = id;
    if (fresh) {
      this.flags = defaults();
      this.splitOn = false;
      this.fraction = 0.5;
    }
    this.reload();
    this.panel.hidden = false;
    // Leave the experiment canvas unobstructed until a touch player asks for controls.
    this.panel.open = !document.body.classList.contains('touch-enabled');
    this.sync();
    this.onConditionsChange?.();
    return this.snapshot();
  }

  private reload() {
    if (this.id === null) return;
    this.loading = true;
    try {
      this.ports.load(this.id,this.seed);
      this.ports.apply({...this.flags});
      this.ports.split(this.splitOn,this.fraction);
    } finally { this.loading = false; }
    document.body.classList.add('counterfactual-open');
    el('cfPulseWind').hidden = this.id !== 18 || !this.ports.pulseWind;
    if (this.id === 18) el('labHint').textContent = '启动后仅左舱开启；右舱保持密闭。释放爆风可单独对比下方风道。';
    if (this.id === 17) el('labHint').textContent = '中央是冰透镜，上方独立石室用于观察拐角反弹光。';
    this.select.value = String(this.id);
    el('cfSeedReadout').textContent = '种子 · '+this.seed;
    el('cfNotice').textContent = '已回到第 0 步，保持当前开关。';
    this.render();
  }

  rerun() {
    if (this.active) {
      this.sync();
      this.reload();
    }
    return this.snapshot();
  }

  leave() {
    if (this.loading || !this.active) return;
    this.id = null;
    this.panel.hidden = true;
    document.body.classList.remove('counterfactual-open');
    this.ports.restore?.();
    this.onConditionsChange?.();
  }

  setFactor(key: LabFactor, enabled: boolean) {
    if (!Object.hasOwn(this.flags,key) || typeof enabled !== 'boolean') throw new TypeError('无效的实验开关');
    if (!this.active || this.blocked(key)) return this.snapshot();
    this.flags = this.ports.readFactors?.() ?? this.flags;
    this.flags[key] = enabled;
    this.ports.apply({...this.flags});
    this.onConditionsChange?.();
    el('cfNotice').textContent = '已热切换；从同一初态比较时，请同种子重跑。';
    this.render();
    return this.snapshot();
  }

  private blocked(key: LabFactor, c = this.ports.capabilities()) {
    return (key === 'multiBounceGI' && !c.rc) || (key === 'jfaAcceleration' && !c.jfa);
  }

  setSplit(on: boolean, fraction: number) {
    if (typeof on !== 'boolean' || !Number.isFinite(fraction)) throw new TypeError('无效的分屏设置');
    if (!this.active) return this.snapshot();
    this.splitOn = this.ports.capabilities().rc && on;
    this.fraction = clamp(fraction);
    this.ports.split(this.splitOn,this.fraction);
    this.render();
    return this.snapshot();
  }

  sync() {
    if (!this.active) return;
    this.flags = this.ports.readFactors?.() ?? this.flags;
    const split = this.ports.readSplit?.();
    if (split) {
      this.splitOn = split.active;
      this.fraction = clamp(split.fraction);
    }
    const c = this.ports.capabilities();
    const key = [this.splitOn,this.fraction,c.rc,c.jfa].join(':');
    if (key !== this.syncKey) this.render(c);
    this.syncKey = key;
  }

  private render(c = this.ports.capabilities()) {
    for (const [key,b] of this.boxes) {
      const unavailable = this.blocked(key,c);
      if (b.disabled !== unavailable) b.disabled = unavailable;
      const checked = !unavailable && this.flags[key];
      if (b.checked !== checked) b.checked = checked;
      const hint = unavailable ? '当前渲染器不支持此功能。' : '';
      if (b.parentElement!.title !== hint) b.parentElement!.title = hint;
    }
    const rc = c.rc;
    this.splitBox.disabled = !rc;
    this.splitBox.checked = this.splitOn && rc;
    this.range.disabled = !this.splitBox.checked;
    const pct = String(Math.round(this.fraction*100));
    if (this.range.value !== pct) this.range.value = pct;
    const out = el('cfSplitText');
    if (out.textContent !== pct+'%') out.textContent = pct+'%';
  }

  snapshot() {
    const live = this.active ? this.ports.readFactors?.() : null;
    return { active:this.active, preset:this.id, seed:this.seed, factors:{...(live ?? this.flags)},
      split:this.splitOn, fraction:this.fraction, capabilities:{...this.ports.capabilities()} };
  }
}
