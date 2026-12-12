// Default: bundle the TS sources before timing (no CJS export-star proxy getters).
// --cjs: after npm test, preserve tsc's module boundaries for historical comparison.
if (process.argv.includes('--cjs')) {
  require('./phase13-step-cases.cjs');
} else {
  const { readFileSync } = require('node:fs');
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const entry = path.join(__dirname,'phase13-step-cases.cjs');
  const contents = readFileSync(entry,'utf8').replaceAll('../.test-build/','../src/');
  const bundle = require('esbuild').buildSync({
    stdin:{ contents, resolveDir:__dirname }, bundle:true, platform:'node', format:'cjs', write:false,
  });
  const child = spawnSync(process.execPath,['-'],{
    input:bundle.outputFiles[0].contents, stdio:['pipe','inherit','inherit'],
  });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
}
