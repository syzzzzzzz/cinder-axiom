const { createHash } = require('node:crypto');
const { writeFile } = require('node:fs/promises');
const { endianness } = require('node:os');
const { replayHeadless, encodeSnapshot } = require('../.test-build/sim-core/HeadlessReplay');

function leBytes(array) {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  if (endianness() === 'LE' || array.BYTES_PER_ELEMENT === 1) return bytes;
  const copy = Buffer.from(bytes);
  if (array.BYTES_PER_ELEMENT === 2) return copy.swap16();
  if (array.BYTES_PER_ELEMENT === 4) return copy.swap32();
  if (array.BYTES_PER_ELEMENT === 8) return copy.swap64();
  throw TypeError('Unsupported sampled lane');
}

function fieldHash(frame) {
  const h = createHash('sha256');
  h.update('cinder-axiom/sample-fields/v1\0');
  const header = Buffer.allocUnsafe(12);
  header.writeUInt32LE(frame.tick, 0);
  header.writeUInt32LE(frame.width, 4);
  header.writeUInt32LE(frame.height, 8);
  h.update(header);
  const entry = Buffer.allocUnsafe(8);
  for (const [id, lane] of frame.lanes) {
    entry.writeUInt32LE(id, 0);
    entry.writeUInt32LE(lane.byteLength, 4);
    h.update(entry).update(leBytes(lane));
  }
  return h.digest('hex');
}

function parse(text, fallback) {
  if (text === undefined) return fallback;
  if (!/^(?:[0-9]+|0[xX][0-9a-fA-F]+)$/.test(text)) throw Error('Expected an unsigned integer');
  return Number(text);
}

async function main(args) {
  const capture = args.length === 4 && args[2] === '--frame' && args[3];
  if (!capture && args.length > 2) throw Error('Usage: npm run replay:headless -- [seed] [ticks] [--frame path]');
  const seed = parse(args[0], 0x13254085), ticks = parse(args[1], 1000), checkpoints = [];
  let frameData;
  replayHeadless(seed, ticks, frame => {
    checkpoints.push({ tick: frame.tick, sampledFieldSha256: fieldHash(frame) });
    if (capture && frame.tick === ticks) frameData = {
      width: frame.width, height: frame.height, tick: frame.tick, inputSequence: Math.ceil(frame.tick / 5),
      materialVersion: 1, // Diagnostic-view schema, not the future restorable material table version.
      sections: frame.lanes.map(([id, value]) => ({ id: 0x5100 + id, bytes: Uint8Array.from(leBytes(value)) })),
    };
  });
  if (frameData) await writeFile(capture, await encodeSnapshot(frameData), { flag: 'wx' });
  return { scope: 'diagnostic-sampled-fields', restorable: false, backend: 'ts', seed, ticks, checkpoints };
}

if (require.main === module) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = { main, fieldHash };
