# Phase 13.3 · thermal face exchange candidate

Only ThermalEngine's east/south exchange stencil is replaced. The production
default is still TypeScript. No new runtime dependency, downloads, implicit
switch on startup, or persistence of backend state. This is a differential
experiment, not a full engine port.

From the project root, with project dependencies, Rust stable and the
wasm32-unknown-unknown standard library installed (no wasm-pack needed):

```sh
sh scripts/phase13-wasm-build.sh
./node_modules/.bin/tsc -p tsconfig.test.json
node tests/setup.cjs
node scripts/phase13-wasm-verify.cjs
node scripts/phase13-wasm-bench.cjs
```

## Contract

Call selectThermalKernel(world, mode, bytes) between steps with a trusted local
build. The per-world WeakMap owns scratch memory, not simulation state. Mode
is wasm-scalar, wasm-simd or ts (instrumented reference). Missing/invalid
binary, variant mismatch, rejected descriptor or trap before dispatch falls
back to TS and increments failures. The differential harness requires **zero**
fallbacks for valid binaries. There is no retry after event dispatch begins.

ABI v2: module exports nonshared memory, arena_base(), abi_version(),
variant() (0 scalar / 1 SIMD), flux(base). One 16-byte-aligned little-endian
u32 descriptor at arena_base(), 36 words:

- 0–6: magic 0x54464c58, version 2, word count 36, nonzero generation, width,
  height, stride = width. N = width × height ≤ 4194304.
- 7–15: inclusive left/top/right/bottom, tile columns and rows (ceil each
  dimension / 16), exclusive byte end, material count M, metal ID. C = tile
  count. Empty tiles have x1 = -1.
- 16–35: ten (absolute byte offset, length in bytes) pairs. Contiguous blocks
  aligned up to 16 bytes each: u8 material[N], i16 temperature[N], f32
  residue[N], f32 delta[N] (in/out), i16 x0/y0/x1/y1[C] (four blocks),
  immutable f32 conductivity[M × M] loaded once, u32 face journal[2N].

Return: count of ordered metal face labels (2 × source index + south bit).
Negative status without commit: -1 base, -2 header, -3 dimensions, -4 bounds
or stride metadata, -5 layout, -6 exclusive end, -7 material, -8 dirty rect.
SIMD pairs adjacent interior cells in f64x2; serial scatter preserves f32
rounding order. The host reconstructs signed flux in f64 from pre-step
temperatures before committing delta. The sink must not mutate thermal inputs.

## Interpretation

The verifier compares an independent bitmap oracle and then production state
at every tick. The benchmark rotates modes, checks final field hashes, reports
nearest-rank percentiles, and separates copy-in, kernel and commit times.
Full timings include preset updates and SimulationEngine.step, not rendering
or game actors. Inner timing is absent in ts-default. Do not subtract
percentiles to infer copy cost. Full-grid staging penalizes sparse scenes;
a faster pure kernel alone is not a deployment criterion.
