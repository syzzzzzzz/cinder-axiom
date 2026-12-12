/** Deterministic state graph; serializes data only, never constructs code named by the input. */
type Lane = Int8Array | Uint8Array | Uint8ClampedArray | Int16Array | Uint16Array |
  Int32Array | Uint32Array | Float32Array | Float64Array;
const lanes = {
  Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
  Int32Array, Uint32Array, Float32Array, Float64Array,
};
type LaneName = keyof typeof lanes;
type Ref = null | boolean | string | number | ['id', number] | ['scalar', string];
type Fields = [string, Ref][];
type Node = ['lane', LaneName, number, number] | ['array' | 'set', Ref[]] | ['object', string, Fields];
type DataMap = Record<string, unknown>;

export interface GraphPolicy {
  ignore(owner: string, key: string): boolean;
  instantiate(kind: string): object | undefined;
  variableLane(owner: string, key: string): boolean;
  // Only for explicitly recognized historical layouts, never an arbitrary short payload.
  extendLane?(owner: string, key: string, serializedBytes: number): boolean;
}
const utf8 = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_NODES = 65536, MAX_KEYS = 1 << 23, MAX_DEPTH = 128, MAX_DESCRIPTOR = 24 << 20;
const little = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const scalar = new Map<string, number | undefined>([
  ['undefined', undefined], ['-0', -0], ['Infinity', Infinity], ['-Infinity', -Infinity], ['NaN', NaN],
]);

function need(ok: unknown, why: string): asserts ok {
  if (!ok) throw new RangeError('PHS3 graph: ' + why);
}
function fields(value: object, policy: GraphPolicy) {
  const o = value as DataMap, kind = Object.getPrototypeOf(value)?.constructor?.name ?? 'Object';
  return Object.keys(o).sort().filter(key => typeof o[key] !== 'function' && !policy.ignore(kind, key));
}
function kindOf(value: object) { return Object.getPrototypeOf(value)?.constructor?.name ?? 'Object'; }
function safeKey(key: string) { return !['__proto__', 'constructor', 'prototype'].includes(key); }

export function packGraph(root: object, policy: GraphPolicy) {
  need(little, 'host endianness');
  const ids = new Map<object, number>(), nodes: Node[] = [], chunks: Uint8Array[] = [];
  let bytes = 0, keys = 0;
  const visit = (value: unknown, depth: number): Ref => {
    need(depth <= MAX_DEPTH && ++keys <= MAX_KEYS, 'graph limit');
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (Object.is(value, -0)) return ['scalar', '-0'];
      return Number.isFinite(value) ? value : ['scalar', String(value)];
    }
    if (value === undefined) return ['scalar', 'undefined'];
    need(typeof value === 'object', 'unsupported state value');
    const old = ids.get(value);
    if (old !== undefined) return ['id', old];
    const id = nodes.length;
    need(id < MAX_NODES, 'node limit');
    ids.set(value, id);
    nodes.push(['array', []]);
    if (ArrayBuffer.isView(value)) {
      const tag = kindOf(value) as LaneName;
      need(Object.hasOwn(lanes, tag), 'unknown lane ' + tag);
      const v = value as Lane;
      const raw = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      nodes[id] = ['lane', tag, bytes, v.byteLength];
      chunks.push(raw);
      bytes += v.byteLength;
    } else if (Array.isArray(value) || value instanceof Set) {
      nodes[id] = [Array.isArray(value) ? 'array' : 'set', Array.from(value, item => visit(item, depth + 1))];
    } else {
      const tag = kindOf(value);
      nodes[id] = ['object', tag, fields(value, policy).map(key => {
        need(safeKey(key), 'reserved key');
        return [key, visit((value as DataMap)[key], depth + 1)];
      })];
    }
    return ['id', id];
  };
  visit(root, 0);
  need(bytes < 256 * 1024 * 1024, 'lane budget');
  const data = new Uint8Array(bytes || 1);
  let at = 0;
  for (const lane of chunks) { data.set(lane, at); at += lane.byteLength; }
  const descriptor = utf8.encode(JSON.stringify(nodes));
  need(descriptor.length <= MAX_DESCRIPTOR, 'descriptor budget');
  return { descriptor, data };
}

export function unpackGraph(descriptor: Uint8Array, data: Uint8Array, root: object, policy: GraphPolicy) {
  need(little && descriptor.length <= MAX_DESCRIPTOR, 'descriptor budget or endianness');
  const nodes = JSON.parse(decoder.decode(descriptor)) as Node[];
  need(Array.isArray(nodes) && nodes.length > 0 && nodes.length <= MAX_NODES, 'node count');
  let offset = 0, keys = 0;
  for (const node of nodes) {
    need(Array.isArray(node) && ['lane', 'object', 'array', 'set'].includes(node[0]), 'node tag');
    if (node[0] !== 'lane') continue;
    const [, type, start, length] = node;
    need(node.length === 4 && Object.hasOwn(lanes, type) && start === offset, 'lane directory');
    need(Number.isSafeInteger(length) && length >= 0 && length <= data.length - start, 'lane range');
    need(length % lanes[type].BYTES_PER_ELEMENT === 0, 'lane alignment');
    offset += length;
  }
  need(offset === data.length || offset === 0 && data.length === 1 && data[0] === 0, 'lane payload');
  const complete = new Map<number, object>(), consumed = new Set<object>();
  const visit = (ref: Ref, hint: unknown, owner: string, key: string, depth: number): unknown => {
    need(depth <= MAX_DEPTH && ++keys <= MAX_KEYS, 'graph limit');
    if (!Array.isArray(ref)) {
      need(ref === null || ['number', 'string', 'boolean'].includes(typeof ref), 'scalar shape');
      need(hint === null || typeof hint !== 'object', 'non-scalar field ' + key);
      need(typeof ref !== 'number' || Number.isFinite(ref), 'non-finite JSON number');
      need(typeof hint !== 'number' || typeof ref === 'number', 'numeric field ' + key);
      if (typeof hint === 'boolean' || typeof hint === 'string') need(typeof ref === typeof hint, 'field type ' + key);
      return ref;
    }
    need(ref.length === 2, 'reference shape');
    if (ref[0] === 'scalar') {
      need(scalar.has(ref[1]), 'scalar tag');
      const value = scalar.get(ref[1]);
      need(hint === undefined || typeof hint === typeof value, 'scalar mismatch ' + key);
      return value;
    }
    need(ref[0] === 'id' && Number.isInteger(ref[1]) && ref[1] >= 0 && ref[1] < nodes.length, 'reference range');
    const id = ref[1], node = nodes[id], old = complete.get(id);
    if (old) {
      need(hint == null || typeof hint === 'object' && kindOf(hint) === kindOf(old), 'alias type ' + key);
      return old;
    }
    if (node[0] === 'lane') {
      const [, type, start, length] = node;
      const hinted = hint == null ? undefined : hint as Lane;
      need(!hinted || ArrayBuffer.isView(hinted) && kindOf(hinted) === type, 'lane type ' + key);
      const extend = hinted && length < hinted.byteLength && policy.extendLane?.(owner, key, length);
      need(!hinted || hinted.byteLength === length || extend || policy.variableLane(owner, key), 'lane length ' + key);
      const Ctor = lanes[type];
      const copy = new Uint8Array(extend ? hinted.byteLength : length);
      copy.set(data.subarray(start, start + length));
      const result = new Ctor(copy.buffer);
      complete.set(id, result);
      return result;
    }
    if (node[0] === 'array' || node[0] === 'set') {
      const [, entries] = node;
      need(node.length === 2 && Array.isArray(entries) && entries.length <= MAX_KEYS, 'collection length');
      const array = node[0] === 'array';
      need(hint == null || (array ? Array.isArray(hint) : hint instanceof Set), 'collection type ' + key);
      const items: unknown[] = [], set = new Set<unknown>();
      complete.set(id, array ? items : set);
      for (let i = 0; i < entries.length; i++) {
        const value = visit(entries[i], Array.isArray(hint) ? hint[i] : undefined, owner, key, depth + 1);
        if (array) items.push(value); else set.add(value);
      }
      need(array || set.size === entries.length, 'duplicate set members');
      return array ? items : set;
    }
    need(node[0] === 'object' && node.length === 3 && typeof node[1] === 'string' && Array.isArray(node[2]), 'record');
    const [, tag, entries] = node;
    const matching = hint !== null && typeof hint === 'object' && kindOf(hint) === tag;
    if (hint != null) need(matching, 'record kind ' + key);
    const target = matching && !consumed.has(hint) ? hint : tag === 'Object' ? {} : policy.instantiate(tag);
    need(target, 'unregistered object ' + tag);
    consumed.add(target);
    complete.set(id, target);
    const o = target as DataMap, strict = tag !== 'Object' || depth === 0;
    const expected = strict ? fields(o, policy) : [];
    if (strict) need(entries.length === expected.length, 'field count ' + tag);
    let prior = '';
    for (const entry of entries) {
      need(Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string', 'field record');
      const [name, child] = entry;
      need(name > prior && safeKey(name) && !policy.ignore(tag, name), 'record key');
      need(!strict || Object.hasOwn(o, name) && typeof o[name] !== 'function', 'unknown field ' + name);
      o[name] = visit(child, o[name], tag, name, depth + 1);
      prior = name;
    }
    return target;
  };
  need(visit(['id', 0], root, '', '', 0) === root && complete.size === nodes.length, 'root or orphan');
}
