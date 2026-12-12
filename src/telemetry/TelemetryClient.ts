// Only these game-owned fields can leave the process. Never serialize arbitrary engine objects.
type Scalar = string | boolean | number | null;
type Fields = Record<string, Scalar>;
type Event = Fields & { type: string; sessionId: string; runId: string; at: number };
export type KillKind = 'direct' | 'environment' | 'breach' | 'backdraft';
export interface BenchmarkSample {
  renderer: string;
  hardwareAccelerated: boolean | null;
  gpuTimingSupported: boolean;
  gpuTotalMs: number | null;
  cpuSubmitMs: number | null;
}
export interface Ports {
  now(): number;
  wall(): number;
  uuid(): string;
  get(key: string): string | null;
  store(key: string, value: string): void;
  discover(): Promise<boolean>;
  post(event: Event): void;
}
const pref = 'mininoita.telemetry.enabled';
const journal = 'mininoita.telemetry.events.v1';
const biomes = new Set(['MINES', 'FLOODED', 'CORROSIVE', 'FOUNDRY', 'FROZEN_VAULT', 'CRYSTAL_HALL']);
const picks = new Set(('ACID_FLASK MINING_LASER CHAIN_LIGHTNING WET_CRIT fireWard insulated jetTank lifesteal ' +
  'reservoir quick focus relic OVERHEAT RECOIL BLOOD FOCUS SPARK_BOLT FIREBALL OIL_FLASK WATER_FLASK').split(' '));
const counters = () => ({ kills: 0, environmentKills: 0, breachKills: 0, backdraftKills: 0 });
const cleanMs = (n: number | null) => typeof n === 'number' && Number.isFinite(n) && n >= 0
  ? Math.round(n * 100) / 100 : null;
function family(s: string) {
  for (const [label, re] of Object.entries({
    software: /swiftshader|llvmpipe|software|softpipe/i, nvidia: /nvidia|geforce/i, amd: /radeon|amd/i,
    intel: /intel/i, apple: /apple/i, qualcomm: /adreno|qualcomm/i, arm: /mali|\barm\b/i,
  })) if (re.test(s)) return label;
  return 'other';
}
export class TelemetryClient {
  enabled: boolean;
  transport: 'local' | 'checking' | 'connected' = 'local';
  private records: Event[] = [];
  private queue: Event[] = [];
  private generation = 0;
  private session = '';
  private run = '';
  private lastDeath: { id: string; time: number } | null = null;
  private depth = 1;
  private biome = 'MINES';
  private stats = counters();
  private active = 0;
  private since: number | null = null;
  private playing = false;
  private visible = true;
  constructor(private p: Ports) {
    this.enabled = p.get(pref) !== 'off';
    try {
      const rows = JSON.parse(p.get(journal) || '[]');
      if (Array.isArray(rows) && this.enabled) this.records = rows.slice(-256);
    } catch { /* Corrupt or disabled storage does not affect the game. */ }
    if (this.enabled) this.connect();
  }
  private connect() {
    const token = ++this.generation;
    this.transport = 'checking';
    void Promise.resolve().then(() => this.p.discover()).catch(() => false).then(ok => {
      if (token !== this.generation || !this.enabled) return;
      this.transport = ok ? 'connected' : 'local';
      const waiting = this.queue.splice(0);
      if (ok) for (const row of waiting) this.send(row);
    });
  }
  private send(row: Event) {
    try { this.p.post(row); } catch { /* Local journal remains available. */ }
  }
  setEnabled(on: boolean) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.p.store(pref, on ? 'on' : 'off');
    if (on) { this.connect(); return; }
    ++this.generation;
    this.transport = 'local';
    this.records = []; this.queue = []; this.run = ''; this.session = ''; this.lastDeath = null;
    this.since = null;
    this.p.store(journal, '[]');
  }
  exportJSON() { return JSON.stringify({ version: 1, events: this.records }, null, 2); }
  private emit(type: string, id: string, fields: Fields) {
    if (!this.enabled) return;
    this.session ||= this.p.uuid();
    const row: Event = { v: 1, type, sessionId: this.session, runId: id, at: this.p.wall(), ...fields };
    this.records.push(row);
    if (this.records.length > 256) this.records.shift();
    this.p.store(journal, JSON.stringify(this.records));
    if (this.transport === 'connected') this.send(row);
    else if (this.transport === 'checking' && this.queue.length < 64) this.queue.push(row);
  }
  start(depth: number, biome: string, kit?: 'oil' | 'storm') {
    if (!this.enabled) return;
    if (this.run) this.finish('abandoned');
    this.run = this.p.uuid();
    this.location(depth, biome); this.active = 0; this.stats = counters(); this.playing = true;
    this.since = this.visible ? this.p.now() : null;
    const f: Fields = { depth: this.depth, biome: this.biome };
    if (kit === 'oil' || kit === 'storm') f.kit = kit;
    if (this.lastDeath && this.p.now() - this.lastDeath.time <= 30_000) {
      f.previousDeathRunId = this.lastDeath.id; f.restartedWithin30s = true;
    }
    this.lastDeath = null; this.emit('run_start', this.run, f);
  }
  location(depth: number, biome: string) {
    if (Number.isFinite(depth)) this.depth = Math.max(1, Math.trunc(depth));
    if (biomes.has(biome)) this.biome = biome;
  }
  private clock() {
    const t = this.p.now();
    if (this.since !== null) this.active += Math.max(0, t - this.since);
    this.since = this.playing && this.visible && this.run ? t : null;
  }
  setPlaying(on: boolean) {
    if (this.playing !== on) { this.playing = on; this.clock(); }
  }
  setVisible(on: boolean) {
    if (this.visible !== on) { this.visible = on; this.clock(); }
  }
  kill(kind: KillKind, count = 1) {
    if (!this.run || !Number.isSafeInteger(count) || count <= 0) return;
    this.stats.kills += count;
    if (kind !== 'direct') this.stats.environmentKills += count;
    if (kind === 'breach') this.stats.breachKills += count;
    if (kind === 'backdraft') this.stats.backdraftKills += count;
  }
  pick(id: string, source: 'shrine' | 'cache' = 'shrine') {
    if (!this.run || !picks.has(id)) return;
    this.emit('shrine_pick', this.run, { pick: id, source: source === 'cache' ? source : 'shrine',
      biome: this.biome, depth: this.depth });
  }
  discard() { this.run = ''; this.lastDeath = null; this.since = null; this.playing = false; }
  finish(outcome: 'death' | 'victory' | 'abandoned') {
    if (!this.run) return;
    this.playing = false; this.clock();
    const fields = { depth: this.depth, biome: this.biome, activeMs: Math.round(this.active), ...this.stats };
    if (outcome === 'death') {
      this.emit('player_death', this.run, fields);
      this.lastDeath = { id: this.run, time: this.p.now() };
    }
    if (outcome === 'abandoned') this.emit('run_abandoned', this.run, fields);
    else this.emit('run_end', this.run, { ...fields, outcome });
    this.run = '';
  }
  benchmark(s: BenchmarkSample) {
    if (!this.enabled) return;
    const kind = family(s.renderer);
    this.emit('gpu_benchmark', this.run || this.p.uuid(), {
      family: kind, hardwareAccelerated: kind === 'software' ? false : s.hardwareAccelerated,
      gpuTimingSupported: s.gpuTimingSupported, gpuTotalMs: s.gpuTimingSupported ? cleanMs(s.gpuTotalMs) : null,
      cpuSubmitMs: cleanMs(s.cpuSubmitMs),
    });
  }
}
export function createBrowserTelemetry() {
  const client = new TelemetryClient({
    now: () => performance.now(), wall: () => Date.now(),
    uuid: () => {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
      const s = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
      return [s.slice(0, 8), s.slice(8, 12), s.slice(12, 16), s.slice(16, 20), s.slice(20)].join('-');
    },
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    store: (k, v) => { try { localStorage.setItem(k, v); } catch { /* restricted storage */ } },
    discover: async () => {
      if (!/^https?:$/.test(location.protocol)) return false;
      const res = await fetch('/', { method: 'HEAD', redirect: 'error',
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      return res.ok && res.headers.get('X-MiniNoita-Telemetry') === '1';
    },
    post: row => {
      const body = JSON.stringify(row);
      const url = '/api/telemetry';
      void fetch(url, { method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'origin', headers: { 'Content-Type': 'application/json' }, keepalive: true, body,
      }).catch(() => { /* best effort; do not retry stale player events */ });
    },
  });
  const visible = () => client.setVisible(!document.hidden);
  visible();
  document.addEventListener('visibilitychange', visible);
  window.addEventListener('pagehide', e => { if (!e.persisted) client.finish('abandoned'); });
  return client;
}
