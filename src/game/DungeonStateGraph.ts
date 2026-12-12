import { packGraph, unpackGraph } from '../sim-core/CheckpointGraph';

const present = {
  ignore: () => false,
  instantiate: () => undefined,
  variableLane: () => false,
};
const safeKey = (k: string) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype';
type Fields = Record<string, unknown>;
type Kind = 'record' | 'map' | 'set' | 'array' | 'external' | 'custom';
interface HostNode { tag: Kind; id?: string; value?: unknown }
export interface HostAdapter {
  id: string;
  prototype: object;
  omit?: readonly string[];
  encode?: (v: object) => unknown;
  decode?: (v: unknown, externals: Fields) => object;
}
function assert(ok: unknown, why: string): asserts ok {
  if (!ok) throw new RangeError('Dungeon checkpoint: ' + why);
}

export function packDungeonGraph(value: object, registry: readonly HostAdapter[], refs: Fields) {
  const seen = new Map<object, HostNode>(), externals = new Map<unknown, string>();
  const byProto = new Map(registry.map(r => [r.prototype, r]));
  for (const [id, v] of Object.entries(refs)) externals.set(v, id);
  const walk = (v: unknown): unknown => {
    if (v == null || typeof v !== 'object') {
      assert(typeof v !== 'function' && typeof v !== 'symbol' && typeof v !== 'bigint', 'unsupported lane');
      return v;
    }
    if (ArrayBuffer.isView(v)) return v;
    const old = seen.get(v);
    if (old) return old;
    const ext = externals.get(v), prototype = Object.getPrototypeOf(v);
    const rule = byProto.get(prototype);
    const tag = ext ? 'external' : rule?.encode ? 'custom' : v instanceof Map ? 'map' :
      v instanceof Set ? 'set' : Array.isArray(v) ? 'array' : 'record';
    const n: HostNode = { tag, id: ext ?? rule?.id };
    seen.set(v, n);
    if (ext) return n;
    if (rule?.encode) n.value = walk(rule.encode(v));
    else if (tag === 'map') n.value = Array.from(v as Map<unknown, unknown>, ([k, o]) => [walk(k), walk(o)]);
    else if (tag === 'set' || tag === 'array') n.value = Array.from(v as Iterable<unknown>, walk);
    else {
      assert(prototype === Object.prototype || rule, 'unregistered live class ' + prototype?.constructor?.name);
      const record: Fields = {};
      for (const k of Object.keys(v as Fields).sort()) {
        const desc = Object.getOwnPropertyDescriptor(v, k);
        assert(safeKey(k), 'reserved field');
        if (rule?.omit?.includes(k) || !desc || !('value' in desc) || typeof desc.value === 'function') continue;
        record[k] = walk(desc.value);
      }
      n.value = record;
    }
    return n;
  };
  return packGraph({ root: walk(value) }, present);
}

export function unpackDungeonGraph(descriptor: Uint8Array, lanes: Uint8Array, registry: readonly HostAdapter[],
  externals: Fields): unknown {
  const envelope: Fields = { root: undefined };
  unpackGraph(descriptor, lanes, envelope, present);
  const seen = new Map<HostNode, unknown>(), byId = new Map(registry.map(r => [r.id, r]));
  const walk = (value: unknown): unknown => {
    if (value == null || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
    const n = value as HostNode;
    if (seen.has(n)) return seen.get(n);
    if (n.tag === 'external') {
      assert(typeof n.id === 'string' && Object.hasOwn(externals, n.id), 'foreign graph reference');
      return externals[n.id];
    }
    const rule = n.id ? byId.get(n.id) : undefined;
    assert(!n.id || rule, 'unregistered host kind');
    if (n.tag === 'custom') {
      assert(rule?.decode, 'missing decoder');
      // Custom records cannot hold back-references into their own opaque body.
      seen.set(n, undefined);
      const v = rule.decode(walk(n.value), externals);
      assert(Object.getPrototypeOf(v) === rule.prototype, 'restored type');
      seen.set(n, v);
      return v;
    }
    if (n.tag === 'record') {
      const data = n.value;
      assert(data && Object.getPrototypeOf(data) === Object.prototype, 'field table');
      const v: Fields = Object.create(rule?.prototype ?? Object.prototype);
      seen.set(n, v);
      for (const [k, child] of Object.entries(data)) {
        assert(safeKey(k) && !rule?.omit?.includes(k), 'reserved field');
        Object.defineProperty(v, k, { value: walk(child), enumerable: true, writable: true, configurable: true });
      }
      return v;
    }
    const nodes = n.value;
    assert(!rule && Array.isArray(nodes), 'collection table');
    if (n.tag === 'map') {
      const m = new Map<unknown, unknown>();
      seen.set(n, m);
      for (const p of nodes) {
        assert(Array.isArray(p) && p.length === 2, 'map pair');
        const k = walk(p[0]);
        assert(!m.has(k), 'duplicate map key');
        m.set(k, walk(p[1]));
      }
      return m;
    }
    if (n.tag === 'set') {
      const s = new Set();
      seen.set(n, s);
      for (const c of nodes) s.add(walk(c));
      assert(s.size === nodes.length, 'duplicate set members');
      return s;
    }
    assert(n.tag === 'array', 'node kind');
    const a: unknown[] = [];
    seen.set(n, a);
    for (const c of nodes) a.push(walk(c));
    return a;
  };
  return walk(envelope.root);
}
