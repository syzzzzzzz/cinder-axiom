const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { restoreDungeonFrame } = require('../.test-build/game/DungeonCheckpoint');
const script = require.resolve('../scripts/verify-dungeon-cold-save.cjs');

test('independent cold OS process restores live dungeon, queued cast, bottle and lore byte-exactly', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cinder-dungeon-cold-'));
  const path = join(dir, 'frame.phs3');
  try {
    function run(args) {
      const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 45000 });
      assert.equal(r.status, 0, r.stderr || r.error?.message);
      return r.stdout.trim().split('\n').map(line => JSON.parse(line));
    }
    const [saved] = run(['save', path]);
    const [cold, resumed] = run(['resume', path]);
    const [continuous] = run(['continuous']);
    console.log({ saved, cold, resumed, continuous });
    assert.deepEqual(resumed, continuous);
    assert.equal(cold.preSteps, 0);
    assert.equal(cold.inputHistory, 0);
    const bytes = readFileSync(path);
    const wrong = Buffer.from(bytes);
    wrong[100] ^= 0x80;
    await assert.rejects(restoreDungeonFrame(wrong), /checksum/i);
    assert.equal((await restoreDungeonFrame(bytes)).sim.ticks, 10);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
