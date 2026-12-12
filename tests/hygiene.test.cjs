const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { checkHygiene } = require('../scripts/lint-hygiene.cjs');

test('hygiene follows browser edges and rejects detached cycles and over-limit source', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mininoita-hygiene-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src/game'), { recursive: true });
  const put = (name, content) => fs.writeFileSync(path.join(root, 'src', name), content);
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      include: ['src'],
      compilerOptions: {
        noLib: true,
        types: [],
        moduleResolution: 'Bundler',
        module: 'ESNext',
        paths: { '@/*': ['./src/*'] },
      },
    }),
  );
  put(
    'main.ts',
    "export type { Foo } from '@/types';\nvoid import('./lazy');\nimport './game/GameApp';\n",
  );
  put('types.ts', 'export type Foo = number;');
  put('lazy.ts', `export const text = "${'a'.repeat(140)}"; // literal content is not code\n`);
  put('game/GameApp.ts', '// Compose only.\n'.repeat(120));
  assert.deepEqual(checkHygiene(root).limits, []);
  put('islandA.ts', "import './islandB';\n");
  put('islandB.ts', "import './islandA';\n");
  put('lazy.ts', ' '.repeat(111) + 'let a = 0;\n' + '//\n'.repeat(450));
  put('game/GameApp.ts', '// Compose only.\n'.repeat(121));
  const errors = checkHygiene(root).limits.join('\n');
  assert.match(errors, /islandA\.ts/);
  assert.match(errors, /islandB\.ts/);
  assert.match(errors, /121 code columns/);
  assert.match(errors, /composition root/);
  assert.match(errors, /451 lines \(max 450\)/);
});
