// CPU-only fixed-tick benchmark. Compare an immutable pre-12A checkout to the current working tree.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'mini12a-benchmark-'));
const baseline = process.env.BASELINE_REF || '782bbde';
const output = process.argv[2] || join(root, 'artifacts/phase-12a-cpu.json');
function run(exe, args, options = {}) {
  const p = spawnSync(exe, args, { cwd: root, maxBuffer: 64 << 20, ...options });
  if (p.status !== 0) throw Error(p.stderr?.toString() || exe + ' failed');
  return p.stdout;
}
const archive = run('git', ['archive', baseline, 'src']);
run('tar', ['-xf', '-', '-C', temp], { input: archive });
const runner = fileURLToPath(new URL('phase12a-sim-driver.ts', import.meta.url));
const rows = [];
for (const [label, dir] of [['baseline', temp], ['12A', root]]) {
  const out = join(temp, label + '.cjs');
  await build({ entryPoints: [runner], outfile: out, platform: 'node', bundle: true, format: 'cjs',
    alias: { '@sim': resolve(dir, 'src') }, logLevel: 'error' });
}
for (const scene of ['replay', 'steady', 'idle']) {
  for (let round = 0; round < (scene === 'steady' ? 3 : 1); round++) {
    for (const label of round % 2 ? ['12A', 'baseline'] : ['baseline', '12A']) {
      const data = run(process.execPath, [join(temp, label + '.cjs'), scene]);
      rows.push({ label, round: round + 1, scene, ...JSON.parse(data) });
      process.stderr.write(label + ' ' + scene + ' ' + (round + 1) + ' done\n');
    }
  }
}
for (let round=1;round<=3;round++) {
  const scene='steady', data=run(process.execPath,[join(temp,'12A.cjs'),scene,'eco']);
  rows.push({label:'12A-eco',round,scene,...JSON.parse(data)});
  process.stderr.write('12A-eco steady '+round+' done\n');
}
mkdirSync(resolve(output, '..'), { recursive: true });
writeFileSync(output, JSON.stringify({ baseline, node: process.version, seed: '0x8aca739b',
  scope: 'CPU simulation step plus source injection; excludes rendering, hashing and statistics.',
  gpuTotalMs: null, gpuTimingSupported: null, hardwareAccelerated: null,
  method: 'Fresh Node processes. 7A seed, dimensions, presets and input stream. No rAF or GPU.',
  ecoScope: '30 Hz coarse-field cadence only. Hash equality not expected to 60 Hz baseline.',
  baselineResidency: 'No 64px residency gate before 12A; eligible macrotiles, not CA dirty count.',
  rows }, null, 2) + '\n');
