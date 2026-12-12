const LIMIT = 256 * 1024 * 1024;
function view(source: Uint8Array): Uint8Array<ArrayBuffer> {
  return source.buffer instanceof ArrayBuffer ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);
}
const encoderAvailable = () => typeof CompressionStream !== 'undefined' &&
  typeof DecompressionStream !== 'undefined';

export async function encodeKernelLane(bytes: Uint8Array) {
  const copy = view(bytes);
  const compressed = encoderAvailable() ? await new Response(
    new Blob([copy]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer() : undefined;
  const useGzip = compressed && compressed.byteLength < bytes.length;
  const data = useGzip ? new Uint8Array(compressed) : copy;
  const lane = new Uint8Array(data.length + 5);
  lane[0] = useGzip ? 1 : 0;
  new DataView(lane.buffer).setUint32(1, bytes.length, true);
  lane.set(data, 5);
  return lane;
}

export async function decodeKernelLane(lane: Uint8Array) {
  if (lane.length < 6) throw new RangeError('Missing kernel compression header');
  const size = new DataView(lane.buffer, lane.byteOffset, lane.byteLength).getUint32(1, true);
  if (!size || size > LIMIT) throw new RangeError('Invalid expanded kernel size');
  if (lane[0] === 0 && size === lane.length - 5) return lane.subarray(5);
  if (lane[0] !== 1 || typeof DecompressionStream === 'undefined') {
    throw new RangeError('Unsupported kernel compression');
  }
  const source = view(lane.subarray(5));
  const stream = new Blob([source]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader(), bytes = new Uint8Array(size);
  let offset = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value.byteLength > size - offset) {
      await reader.cancel();
      throw new RangeError('Expanded kernel exceeds declared size');
    }
    bytes.set(value, offset);
    offset += value.byteLength;
  }
  if (offset !== size) throw new RangeError('Truncated expanded kernel');
  return bytes;
}
