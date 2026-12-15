// Separate crate and Wasm memory: does not change the sealed thermal backend.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const target = 'wasm32-unknown-unknown';
const lib = spawnSync('rustc', ['--print', 'target-libdir', '--target', target], { encoding: 'utf8' });
const wasm = 'crates/field-solver/target/' + target + '/release/field_solver.wasm';
if (lib.status === 0 && existsSync(lib.stdout.trim()) && spawnSync('cargo', ['--version']).status === 0) {
  const build = spawnSync('cargo', ['build', '--offline', '--locked', '--release', '--target', target,
    '--manifest-path', 'crates/field-solver/Cargo.toml'], { stdio: 'inherit' });
  if (build.status !== 0) throw build.error ?? new Error('Field solver build failed');
  process.env.MININOITA_COMPILED_FIELD_FILE = wasm;
} else {
  if (process.argv.some(flag => ['--fields-only', '--strict'].includes(flag))) throw new Error('Install Rust with the wasm32-unknown-unknown target');
  delete process.env.MININOITA_COMPILED_FIELD_FILE;
  console.log('No wasm32 Rust toolchain: using reference TS for the optional field solver.');
}
if (!process.argv.includes('--fields-only')) await import('./phase13-build.mjs');
