import type { LabProbes, ProbeKind } from '../lab/LabProbes';
import { PROBE_COLORS } from './VirtualProbes';
import { name, PROBE_KINDS } from './ProbeTelemetryFields';

const ns = 'http://www.w3.org/2000/svg';
type View = { x:number; y:number; width:number; height:number };
const make = <K extends keyof SVGElementTagNameMap>(k: K) => document.createElementNS(ns, k);

function createMark(kind: ProbeKind, label: string, color: string) {
  const shape = kind === 'point' ? make('circle') : kind === 'line' ? make('line') : make('rect');
  const caption = document.createElement('span');
  caption.textContent = label;
  caption.style.color = color;
  shape.setAttribute('vector-effect', 'non-scaling-stroke');
  shape.setAttribute('fill', kind === 'region' ? color : 'none');
  shape.setAttribute('fill-opacity', '.07');
  shape.setAttribute('stroke', color);
  shape.setAttribute('stroke-width', '1.5');
  const show = (active: boolean) => {
    shape.style.display = active ? '' : 'none';
    caption.hidden = !active;
  };
  show(false);
  return { shape, caption, show };
}
type Mark = ReturnType<typeof createMark>;

export class ProbeGeometryOverlay {
  private readonly svg = make('svg');
  private readonly names = document.createElement('div');
  private readonly nodes: Mark[] = [];
  private readonly cache = new Int32Array(40).fill(-1);
  private readonly drafts = { line:createMark('line','L…','#f5d38d'), region:createMark('region','R…','#e5addb') };
  private vx = -1; private vy = -1; private vw = -1; private vh = -1;

  constructor(stage: HTMLElement) {
    this.svg.id = 'probeShapes';
    this.svg.setAttribute('aria-hidden', 'true');
    this.names.id = 'probeLabels';
    this.names.setAttribute('aria-hidden', 'true');
    for (const kind of PROBE_KINDS) for (let i = 1; i <= (kind === 'point' ? 4 : 2); i++) {
      const color = kind === 'point' ? PROBE_COLORS[i-1] : kind === 'line' ? '#f5d38d' : '#e5addb';
      this.nodes.push(createMark(kind, name(kind, i), color));
    }
    for (const q of [...this.nodes, this.drafts.line, this.drafts.region]) {
      this.svg.append(q.shape);
      this.names.append(q.caption);
    }
    stage.append(this.svg, this.names);
  }

  visible(v: boolean) {
    this.svg.style.display = v ? '' : 'none';
    this.names.hidden = !v;
  }

  private mark(m: Mark, kind: ProbeKind, x: number, y: number, x1: number, y1: number) {
    const { shape, caption } = m;
    if (kind === 'point') {
      shape.setAttribute('cx', String(x)); shape.setAttribute('cy', String(y)); shape.setAttribute('r', '2.2');
    } else if (kind === 'line') {
      shape.setAttribute('x1', String(x)); shape.setAttribute('y1', String(y));
      shape.setAttribute('x2', String(x1)); shape.setAttribute('y2', String(y1));
    } else {
      shape.setAttribute('x', String(Math.min(x, x1))); shape.setAttribute('y', String(Math.min(y, y1)));
      shape.setAttribute('width', String(Math.abs(x1-x)+1)); shape.setAttribute('height', String(Math.abs(y1-y)+1));
    }
    const left = (x - this.vx) / this.vw, top = (y - this.vy) / this.vh;
    caption.hidden = left < 0 || left >= 1 || top < 0 || top >= 1;
    caption.style.left = 'clamp(2px, ' + (100 * left) + '% + 5px, 100% - 42px)';
    caption.style.top = 'clamp(2px, ' + (100 * top) + '% - 24px, 100% - 22px)';
  }

  viewportChanged(v: View) { return this.vx !== v.x || this.vy !== v.y || this.vw !== v.width || this.vh !== v.height; }

  sync(model: LabProbes, v: View) {
    if (this.viewportChanged(v)) {
      this.vx = v.x; this.vy = v.y; this.vw = v.width; this.vh = v.height;
      this.svg.setAttribute('viewBox', v.x+' '+v.y+' '+v.width+' '+v.height);
      this.cache.fill(-1);
    }
    let slot = 0;
    for (const kind of PROBE_KINDS) for (let i = 1; i <= (kind === 'point' ? 4 : 2); i++, slot++) {
      const r = model.history(kind, i), c = this.cache, k = slot * 5, a = Number(r.active);
      if (c[k] === a && c[k+1] === r.x && c[k+2] === r.y && c[k+3] === r.x1 && c[k+4] === r.y1) continue;
      c[k] = a; c[k+1] = r.x; c[k+2] = r.y; c[k+3] = r.x1; c[k+4] = r.y1;
      const m = this.nodes[slot];
      m.show(!!a);
      if (a) this.mark(m, kind, r.x, r.y, r.x1, r.y1);
    }
  }

  preview(kind: 'line' | 'region', x: number, y: number, x1: number, y1: number) {
    const draft = this.drafts[kind];
    draft.show(true);
    this.mark(draft, kind, x, y, x1, y1);
  }
  cancel() { this.drafts.line.show(false); this.drafts.region.show(false); }
}
