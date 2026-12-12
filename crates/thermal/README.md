# Phase 13.3b · resident thermal and CA kernels

Scalar and SIMD are shipped by `npm run build` when Rust and the Wasm target
are installed. `npm run build:wasm` requires both modules. A machine without
the toolchain can still build the TS-only game. No wasm-pack is required.

The browser starts on TS. A disposable worker compares complete CPU steps
with identical input and checks output bytes. A module is eligible only when
its median is at least 5% lower than the TS reference and its P95 does not
increase. The winner applies on a subsequent scene setup, before rendering
captures the new lanes; missing or unsupported Wasm keeps TS. Automatic mode
skips native flux and packet transfer on at most 24 dirty thermal rectangles.
Deliberate oracle selection disables this sparse threshold. The native CA
packet path remains oracle-only: its measured CA P50 is slower in the furnace.
Automatic selection still accelerates the proven thermal paths.

```sh
npm run build:wasm
npx --no-install tsc -p tsconfig.test.json
node tests/setup.cjs
node scripts/phase13-wasm-verify.cjs
node scripts/phase13-step-bench.cjs
PHASE13_BENCH_AUTO=1 SCENE=sparse node scripts/phase13-step-bench.cjs
```

## Contract

Call selectThermalKernel(world, mode, bytes) between steps with a trusted local
build. The per-world WeakMap owns scratch memory, not simulation state. Mode
is wasm-scalar, wasm-simd or ts (instrumented reference). Missing/invalid
binary, variant mismatch, or a safe pre-write rejection falls
back to TS and increments failures. A native trap can have partial writes; it
is not replayed as TS. The differential harness requires **zero**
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
or game actors. Do not subtract percentiles to infer copy cost. The benchmark
bundles source by default to avoid tsc CommonJS re-export getters; `--cjs`
reproduces the historical module layout.

## Fixed resident layout

The material, sensible-heat and flux accumulator lanes are native views.
The stage following the flux ABI may reserve latent heat, climate stamps and
results, and movable CA packet lanes. Extra layout starts at the next 16-byte
boundary after the original descriptor extent. The size is reserved before
any views are published; never grow memory after attachment.

`air_phase_tile` only handles regular AIR with no latent energy and no
observable extreme-temperature event. Mixed tiles, phase transitions and
ignition still follow the exact JS path. `swap_packet` exchanges all 13
transported lanes when the climate-age mid-swap callback is absent; otherwise
TS preserves its original callback ordering. Background and work buffers do
not move. Neither export makes the full engine a Rust program.

Per-step transfers are bounded dirty-rectangle metadata, climate rows and
the output event journal traversal. The first installation copies the owned
lanes; record this separately. There is no per-step grid staging or grid
readback, and the module is not a render or hardware FPS benchmark.
