// Build-only artwork: adaptive vectors and hand-coded raster fallback, no image inputs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/generate-android-icons.mjs <res-directory>');
const layers = [
  ['#31231f', [[54, 23], [82, 40], [82, 68], [54, 85], [26, 68], [26, 40]]],
  ['#a36633', [[54, 26], [79, 41], [79, 66], [54, 81], [29, 66], [29, 41]]],
  ['#241c1c', [[54, 31], [75, 43], [75, 64], [54, 77], [33, 64], [33, 43]]],
  ['#4b3328', [[33, 43], [54, 31], [75, 43], [54, 51]]],
  ['#6d4b2b', [[33, 64], [54, 56], [75, 64], [54, 77]]],
  ['#bd7934', [[54, 35], [70, 54], [54, 73], [38, 54]]],
  ['#edb95b', [[54, 38], [67, 54], [54, 69], [41, 54]]],
  ['#63382b', [[54, 43], [63, 54], [54, 65], [45, 54]]],
  ['#fff0b0', [[54, 46], [61, 54], [54, 62], [47, 54]]],
  ['#fff9e3', [[54, 48], [59, 54], [54, 54], [49, 54]]],
  ['#cc9752', [[23, 51], [25, 54], [23, 57], [21, 54]]],
  ['#cc9752', [[85, 51], [87, 54], [85, 57], [83, 54]]],
];
const ns = 'xmlns:android="http://schemas.android.com/apk/res/android"';
function save(dir, name, data) {
  mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, dir, name), data);
}
const vector = layers.map(([color, points]) => {
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ') + 'Z';
  return `  <path android:fillColor="${color}" android:pathData="${d}"/>`;
}).join('\n');
save('drawable', 'cinder_icon_foreground.xml', `<vector ${ns}
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
${vector}
</vector>
`);
save('values', 'cinder_icon_values.xml', `<resources>
  <color name="cinder_obsidian">#0b0d12</color>
  <string name="cinder_title">熔序 / Cinder Axiom</string>
</resources>
`);
for (const icon of ['ic_launcher', 'ic_launcher_round']) {
  save('mipmap-anydpi-v26', icon + '.xml', `<adaptive-icon ${ns}>
    <background android:drawable="@color/cinder_obsidian"/>
    <foreground android:drawable="@drawable/cinder_icon_foreground"/>
</adaptive-icon>
`);
}

function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x0, y0] = points[j];
    const [x1, y1] = points[i];
    if ((y0 > y) !== (y1 > y) && x < (x1 - x0) * (y - y0) / (y1 - y0) + x0) hit = !hit;
  }
  return hit;
}
function chunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes]);
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const out = Buffer.alloc(data.length + 8);
  out.writeUInt32BE(bytes.length);
  data.copy(out, 4);
  out.writeUInt32BE((~crc) >>> 0, out.length - 4);
  return out;
}
function iconPng(size, round) {
  const samples = 4;
  const row = size * 4 + 1;
  const raw = Buffer.alloc(row * size);
  const palette = layers.map(([hex, points]) => [Buffer.from(hex.slice(1), 'hex'), points]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const rgb = [0, 0, 0];
    let covered = 0;
    for (let j = 0; j < samples; j++) for (let i = 0; i < samples; i++) {
      const u = (x + (i + .5) / samples) * 108 / size;
      const v = (y + (j + .5) / samples) * 108 / size;
      if (round && (u - 54) ** 2 + (v - 54) ** 2 > 54 ** 2) continue;
      covered++;
      const sheen = Math.max(0, 1 - Math.hypot(u - 50, v - 44) / 73);
      let color = [11 + 8 * sheen, 13 + 3 * sheen, 18 + 3 * sheen];
      for (const [paint, points] of palette) if (inside(u, v, points)) color = paint;
      for (let c = 0; c < 3; c++) rgb[c] += color[c];
    }
    const offset = y * row + 1 + x * 4;
    for (let c = 0; c < 3; c++) raw[offset + c] = covered ? Math.round(rgb[c] / covered) : 0;
    raw[offset + 3] = Math.round(covered * 255 / samples ** 2);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const [density, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  save('mipmap-' + density, 'ic_launcher.png', iconPng(size, false));
  save('mipmap-' + density, 'ic_launcher_round.png', iconPng(size, true));
}
