// Negative control: execute the workflow's actual shell stanza, not a second copy of the pipeline.
// A deliberately red fixture lives only inside a temporary directory; the real game checkout is not modified.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workflow = await readFile(new URL('../.github/workflows/verify.yml', import.meta.url), 'utf8');
const start = workflow.indexOf('        id: lettering\n');
assert.notEqual(start, -1, 'Missing named lettering step');
const step = workflow.slice(start, workflow.indexOf('\n      - ', start));
assert.match(step, /^        shell: bash$/m);
const command = step.split('        run: |\n')[1]?.split('\n').map(line => line.slice(10)).join('\n');
assert.ok(command && command.includes('scripts/verify-world-lettering.mjs'), 'Lettering gate must run');
const dir = await mkdtemp(join(tmpdir(), 'cinder-ci-negative-'));
try {
  await mkdir(join(dir, 'scripts'));
  await writeFile(join(dir, 'scripts/verify-world-lettering.mjs'),
    "process.stderr.write('CI_FIXTURE_INTENTIONAL_FAILURE\\n'); process.exit(43);\n");
  const run = spawnSync('bash', ['-e', '-c', command], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: dir },
  });
  assert.ifError(run.error);
  assert.equal(run.status, 43, 'Failed verifier hidden by tee or a later command');
  const log = await readFile(join(dir, 'world-lettering.log'), 'utf8');
  assert.match(log, /CI_FIXTURE_INTENTIONAL_FAILURE/);
  console.log('CI lettering negative: verifier exit 43 → step exit 43; stderr retained by tee.');
} finally { await rm(dir, { recursive:true, force:true }); }
