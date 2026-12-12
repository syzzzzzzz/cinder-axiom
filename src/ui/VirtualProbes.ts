import type { SimulationEngine } from '../core/SimulationEngine';

export const PROBE_LIMIT = 4;
export const PROBE_WINDOW = 300;
export type ProbeChannel = 'temperature' | 'pressure' | 'speed' | 'oxygen' | 'fuel' | 'lux';
export const PROBE_CHANNELS: Record<ProbeChannel, { label: string; unit: string }> = {
  temperature: { label: '温度', unit: '°C' },
  pressure: { label: '气压', unit: '相对值' },
  speed: { label: '风速', unit: 'px/tick' },
  oxygen: { label: '氧气', unit: '%' },
  fuel: { label: '可燃烟气', unit: '%' },
  lux: { label: '照度', unit: '相对 Lux' },
};
export const PROBE_COLORS = ['#72d6c3', '#ffba65', '#b59aff', '#88c5ff'] as const;
export type ProbePin = { id: number; x: number; y: number; generation: number };
export type ProbeContext = {
  preset?: string | number;
  seed?: string;
  factors?: Readonly<Record<string, boolean>>;
};
type ContextRow = Readonly<{ preset: string; seed: string; factors: string }>;
function contextRow(c: ProbeContext): ContextRow {
  const flags = Object.entries(c.factors ?? {}).sort(([a],[b]) => a.localeCompare(b));
  return Object.freeze({
    preset: String(c.preset ?? ''), seed: String(c.seed ?? ''), factors: JSON.stringify(Object.fromEntries(flags)),
  });
}
function csvText(s: string) {
  // Seeds can be supplied by the player. Prevent spreadsheet formula evaluation on import.
  const literal = /^[\s]*[=+@-]/.test(s) ? "'"+s : s;
  return '"'+literal.replaceAll('"','""')+'"';
}
const exportedContext = (c?: ContextRow) => c ? [c.preset,c.seed,c.factors].map(csvText) : ['','',''];

export type ProbeSample = {
  context?: ContextRow;
  tick: number;
  temperature: number;
  pressure: number | null;
  speed: number | null;
  oxygen: number | null;
  fuel: number | null;
  lux: number | null;
  lightAvailableTick: number | null;
  lightSourceFrame: number | null;
};
type Track = ProbePin & { data: (ProbeSample | undefined)[]; head: number; count: number };

const position = ({ id, x, y, generation }: ProbePin): ProbePin => ({ id, x, y, generation });
function history(track: Track) {
  const rows: ProbeSample[] = [];
  for (let k = 0; k < track.count; k++) {
    const i = (track.head - track.count + k + PROBE_WINDOW) % PROBE_WINDOW;
    rows.push(track.data[i]!);
  }
  return rows;
}

/** All six channels share a fixed simulation-tick timeline. Deferred light only fills its originating row. */
export class VirtualProbes {
  private tracks: (Track | undefined)[] = new Array(PROBE_LIMIT);
  private serial = 0;
  private lastTick = -1;
  revision = 0;
  private context?: () => ProbeContext | undefined;
  private previousContext?: ContextRow;
  setContextProvider(read?: () => ProbeContext | undefined) { this.context = read; }
  private captureContext() {
    const raw = this.context?.();
    if (!raw) return undefined;
    const row = contextRow(raw), old = this.previousContext;
    if (old && old.preset === row.preset && old.seed === row.seed && old.factors === row.factors) return old;
    this.previousContext = row;
    return row;
  }
  get count() { return this.tracks.filter(Boolean).length; }

  /** Internal zero-copy view taking re-usable scratch output; renderer reads only the pin fields. */
  fillPositions(out: ProbePin[]): ProbePin[] {
    out.length=0;
    for(const track of this.tracks) if(track) out.push(track);
    return out;
  }
  positions(): ProbePin[] {
    return this.tracks.flatMap(t => t ? [position(t)] : []);
  }
  place(x: number, y: number, sim: SimulationEngine, slot?: number): number | null {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= sim.world.width || y >= sim.world.height) return null;
    const i = slot === undefined ? this.tracks.findIndex(t => !t) : slot - 1;
    if (!Number.isInteger(i) || i < 0 || i >= PROBE_LIMIT) return null;
    this.tracks[i] = {
      x, y, id: i + 1, generation: ++this.serial,
      data: new Array(PROBE_WINDOW), head: 0, count: 0,
    };
    this.revision++;
    return i + 1;
  }
  remove(id: number) {
    if (!Number.isInteger(id) || !this.tracks[id - 1]) return false;
    this.tracks[id - 1] = undefined;
    this.revision++;
    return true;
  }
  clear() {
    this.tracks.fill(undefined);
    this.lastTick = -1;
    this.revision++;
  }
  resetHistory() {
    for (const t of this.tracks) if (t) {
      t.head = t.count = 0;
      t.generation = ++this.serial;
      t.data.fill(undefined);
    }
    this.lastTick = -1;
    this.revision++;
  }

  sample(sim: SimulationEngine) {
    const tick = sim.ticks;
    if (tick <= 0 || tick <= this.lastTick) return false;
    this.lastTick = tick;
    if (!this.tracks.some(Boolean)) return false;
    const context = this.captureContext();
    const w = sim.world, a = sim.airflow, gas = sim.atmosphere;
    let wrote = false;
    for (const t of this.tracks) {
      if (!t || t.x >= w.width || t.y >= w.height) continue;
      const { x, y } = t, i = y * w.width + x;
      const inAir = x >= a.originX && y >= a.originY
        && x < a.originX + 4 * a.width && y < a.originY + 4 * a.height;
      t.data[t.head] = {
        tick, context, temperature: w.temp[i] + w.tempFraction[i],
        pressure: inAir ? a.pressureAt(x, y) : null,
        speed: inAir ? Math.hypot(a.velocityX(x, y), a.velocityY(x, y)) : null,
        oxygen: gas.enabled ? gas.oxygenAt(x, y) * 100 : null,
        fuel: gas.enabled ? gas.fuelAt(x, y) * 100 : null,
        lux: null, lightAvailableTick: null, lightSourceFrame: null,
      };
      t.head = (t.head + 1) % PROBE_WINDOW;
      t.count = Math.min(PROBE_WINDOW, t.count + 1);
      wrote = true;
    }
    if (wrote) this.revision++;
    return wrote;
  }

  acceptLight(id: number, generation: number, tick: number, lux: number, availableTick: number, sourceFrame?: number) {
    const t = this.tracks[id - 1];
    if (!t || t.generation !== generation || !Number.isFinite(lux) || lux < 0) return false;
    if (!Number.isSafeInteger(tick) || !Number.isSafeInteger(availableTick) || availableTick < tick) return false;
    for (let n = 0; n < t.count; n++) {
      const row = t.data[(t.head - n - 1 + PROBE_WINDOW) % PROBE_WINDOW]!;
      if (row.tick < tick) break;
      if (row.tick !== tick) continue;
      if (row.lux !== null) return false;
      row.lux = lux;
      row.lightAvailableTick = availableTick;
      row.lightSourceFrame = sourceFrame ?? null;
      this.revision++;
      return true;
    }
    return false;
  }

  snapshot() {
    return this.tracks.flatMap(t => t ? [{ ...position(t), samples: history(t).map(s => ({ ...s })) }] : []);
  }
  toCSV(metadata?: ProbeContext) {
    let header = 'probe,x_px,y_px,tick,sim_seconds,temperature_C,pressure_rel,wind_px_per_tick,oxygen_pct,'
      + 'fuel_pct,illuminance_lux_rel,light_available_tick,light_source_frame';
    const tagged = this.tracks.some(t => t && t.data.some(row => row?.context));
    if (tagged) header += ',preset,seed,factors_json';
    const atExport = metadata ? contextRow(metadata) : undefined;
    if (atExport) header += ',export_preset,export_seed,export_factors_json';
    const lines = [header];
    for (const t of this.tracks) if (t) for (const r of history(t)) {
      lines.push([
        'P' + t.id, t.x, t.y, r.tick, r.tick / 60, r.temperature, r.pressure, r.speed,
        r.oxygen, r.fuel, r.lux, r.lightAvailableTick, r.lightSourceFrame,
        ...(tagged ? exportedContext(r.context) : []), ...(atExport ? exportedContext(atExport) : []),
      ].join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
}
