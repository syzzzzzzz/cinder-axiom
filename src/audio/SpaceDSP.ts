/** IR timbres and measured stereo energy are authored independently of Web Audio's auto-normalizer. */
function preset(seconds: number, wet: number, tone: number, shimmer: number, spread: number) {
  return { seconds, wet, tone, shimmer, spread };
}
export const SPACE_PRESETS = {
  TIGHT_TUNNEL: preset(.55,.14,.34,0,.8),
  CATHEDRAL_HALL: preset(1.65,.36,.29,.04,2.3),
  MINES: preset(.57,.16,.27,0,.86),
  FLOODED: preset(.90,.23,.20,0,1.23),
  CORROSIVE: preset(.70,.18,.43,0,.96),
  FOUNDRY: preset(.87,.21,.49,.01,1.39),
  FROZEN_VAULT: preset(1.28,.27,.50,.13,1.68),
  CRYSTAL_HALL: preset(1.73,.33,.57,.18,2.12),
  SANCTUM: preset(1.91,.34,.39,.11,2.39),
} as const;
export type SpaceId = keyof typeof SPACE_PRESETS;
const EARLY_MS = [7,13,23,37,59,83] as const;

export function createSpaceIR(ctx: BaseAudioContext, id: SpaceId): AudioBuffer {
  const {seconds, tone, shimmer, spread} = SPACE_PRESETS[id], rate = ctx.sampleRate;
  const ir = ctx.createBuffer(2, Math.ceil(seconds * rate), rate);
  for (let ch = 0; ch < 2; ch++) {
    const a = ir.getChannelData(ch), start = Math.floor(rate * spread * .011);
    let rng = 137711 + ch * 21341, filtered = 0, energy = 0;
    const decay = Math.exp(-6.7 / a.length);
    let env = 1, sinus = 0, cosinus = 1;
    const angle = 2 * Math.PI * (1980 + 47 * ch) / rate, c = Math.cos(angle), s = Math.sin(angle);
    for (let i = start; i < a.length; i++) {
      rng = (Math.imul(rng,1664525) + 1013904223) >>> 0;
      const noise = rng / 2147483648 - 1;
      filtered += (noise - filtered) * tone;
      const next = sinus * c + cosinus * s;
      cosinus = cosinus * c - sinus * s; sinus = next;
      // A diffuse, air-bright late tail; not a feedback pitch-shifter or a stationary sine.
      a[i] = env * (filtered + shimmer * sinus * (noise - filtered));
      energy += a[i] * a[i]; env *= decay;
    }
    const gain = .76 / Math.sqrt(Math.max(1,energy));
    for (let i = start; i < a.length; i++) a[i] *= gain;
    for (let j = 0; j < EARLY_MS.length; j++) {
      const at = Math.round(rate * .001 * (EARLY_MS[j] * spread + ch * (j % 2 ? 1.3 : .47)));
      if (at < a.length) a[at] += (j % 2 ? -.42 : .52) / (1 + j * .42);
    }
  }
  return ir;
}

const responses = new WeakMap<BaseAudioContext,Map<SpaceId,AudioBuffer>>();

export class SpaceDSP {
  readonly input: BiquadFilterNode;
  readonly nodeCount = 5;
  private current: SpaceId = 'TIGHT_TUNNEL';
  private active = 0;
  private readonly cache: Map<SpaceId,AudioBuffer>;
  private readonly convolvers: ConvolverNode[] = [];
  private readonly levels: GainNode[] = [];
  private pending: SpaceId = 'TIGHT_TUNNEL';
  private switchAt = -Infinity;
  constructor(private readonly ctx: BaseAudioContext, output: AudioNode) {
    this.cache = responses.get(ctx) ?? new Map<SpaceId,AudioBuffer>();
    responses.set(ctx,this.cache);
    this.input = ctx.createBiquadFilter();
    this.input.type = 'highpass'; this.input.frequency.value = 120; this.input.Q.value = .707;
    for (let i = 0; i < 2; i++) {
      const node = ctx.createConvolver(), level = ctx.createGain();
      node.normalize = false;
      this.input.connect(node); node.connect(level); level.connect(output);
      level.gain.value = i === 0 ? SPACE_PRESETS[this.current].wet : 0;
      this.convolvers.push(node); this.levels.push(level);
    }
    this.convolvers[0].buffer = this.response(this.current);
  }
  private response(id: SpaceId) {
    let ir = this.cache.get(id);
    if (!ir) { ir = createSpaceIR(this.ctx,id); this.cache.set(id,ir); }
    return ir;
  }
  setSpace(id: SpaceId) {
    this.pending = id;
    const now = this.ctx.currentTime;
    if (this.pending === this.current || now < this.switchAt) return;
    const next = 1-this.active;
    this.convolvers[next].buffer = this.response(id);
    this.levels[next].gain.setValueAtTime(0,now);
    this.levels[next].gain.linearRampToValueAtTime(SPACE_PRESETS[id].wet,now+.12);
    this.levels[this.active].gain.setValueAtTime(SPACE_PRESETS[this.current].wet,now);
    this.levels[this.active].gain.linearRampToValueAtTime(0,now+.12);
    this.switchAt = now+.12; this.active = next; this.current = id;
  }
}
