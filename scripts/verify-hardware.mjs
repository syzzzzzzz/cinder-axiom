// Uses the production runner and records the driver identity, never inferring GPU time from CPU time.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  dist: { type: 'string', default: 'dist' },
  channel: { type: 'string' }, profile: { type: 'string', default: 'full' },
  out: { type: 'string' }, headed: { type: 'boolean' },
  'require-hardware': { type: 'boolean' }, help: { type: 'boolean' },
} });
if (values.help) {
  console.log('npm run benchmark:gpu -- [--profile full|short|smoke] [--headed] [--require-hardware] [--out path]');
  console.log('Build first: npm run build:release; use --dist path to test unpacked production/APK assets.');
  console.log('Windows defaults to installed Chrome; pass --channel msedge to use installed Edge.');
  console.log('Set CHROMIUM_PATH to a compatible local Chromium. MININOITA_SWIFTSHADER=1 is software CI only.');
  process.exit(0);
}
if (!['full', 'short', 'smoke'].includes(values.profile)) throw Error('Unknown --profile');
if(values.channel && !['chrome','msedge'].includes(values.channel))throw Error('Use --channel chrome or msedge');
const executablePath=process.env.CHROMIUM_PATH||undefined;
const path = resolve(root, values.out || 'artifacts/gpu-benchmark-' + values.profile + '.json');
let server, browser;
try {
  const dist = resolve(root, values.dist);
  for (const file of ['thermal-scalar', 'thermal-simd', 'field-solver']) {
    if (!WebAssembly.validate(await readFile(resolve(dist, 'wasm', file + '.wasm'))))
      throw Error('Missing or invalid release WASM. Run npm run build:release first.');
  }
  server = await preview({ root, build:{ outDir:dist }, preview:{ host:'127.0.0.1', port:0 }, logLevel:'error' });
  const software = process.env.MININOITA_SWIFTSHADER === '1';
  const channel=executablePath?undefined:values.channel??(process.platform==='win32'&&!software?'chrome':undefined);
  browser = await chromium.launch({headless:!values.headed,executablePath,channel,
    args: ['--enable-webgl', ...(process.platform==='win32'?['--ignore-gpu-blocklist']:[]), ...(software ?
      ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => console.error('Browser error:', error.message));
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?skipBench=1');
  await page.waitForFunction(() => typeof window.__MININOITA_GPU_BENCHMARK__ === 'function', null, { timeout: 60000 });
  await page.bringToFront();
  const report = await page.evaluate((profile) => window.__MININOITA_GPU_BENCHMARK__(profile), values.profile);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2) + '\n');
  console.log(await page.locator('#gpuBenchSummary').innerText());
  console.log('JSON:', path);
  if (values['require-hardware'] && report.certification !== 'hardware') {
    console.error('Hardware certification requirements not met; preserving measured report.');
    process.exitCode = 2;
  }
} finally {
  try { await browser?.close(); }
  finally { if (server) await new Promise(resolve => server.httpServer.close(resolve)); }
}
