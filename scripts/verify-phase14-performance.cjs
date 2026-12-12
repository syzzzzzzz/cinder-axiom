const { readFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const esbuild = require('esbuild');

const entry = join(__dirname, 'phase14-performance-cases.cjs');
const source = readFileSync(entry, 'utf8').replaceAll('../.test-build/', '../src/');
const program = esbuild.buildSync({
  stdin: { contents: source, resolveDir: __dirname }, bundle: true, platform: 'node', format: 'cjs', write: false,
}).outputFiles[0].contents;
const child = spawnSync(process.execPath, ['-'], { input: program, stdio: ['pipe', 'inherit', 'inherit'] });
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
