# Phase 14 · Six-field delivery record

Phase 13 freeze: `fa0f85e`. Main already contained the previous 14.1/14.2 work
when the six-field RFC arrived. Preserve those published commits, but qualify
the new tickets only against this RFC's gates.

## 14.0 · Registry and checkpoint directory

- 55 dense material rows; legacy IDs 0–48 unchanged. Six appended records
  for magnet, voltage port, AC coil, ground, graphite, and copper.
- Added versioned PHS3 directory with explicit reserved payload IDs.
  Malformed and unsupported blocks reject; no electromagnetic solve is
  enabled in this ticket.
- An independent process on the prior 14.2 build wrote a tick-27 snapshot
  containing a moving rigid body. The new build cold-loaded it and continued
  to tick 82. The migrated tick-82 control and continuation were identical:
  SHA-256 `63f44f365c4f345163cff1557941e0a0c5e9d9414a9a8f8979402109dfb69f5b`.
- Full local gate: hygiene passed, kernel 62 files / 0 allowances / 0 errors,
  type check passed, tests 532/532 (0 skipped), puzzles 8/8, production build
  with both thermal Wasm variants passed. GameApp.ts: 103 lines.

## 14.1 · Shared pressure operator and closed mass

- Added a separate resident-memory Rust/Wasm weighted Poisson solver with a
  TS oracle. 4,096 bit-exact comparisons across 64 weighted/domain-mask cases.
  Fine BFS still owns packet connectivity; dynamic coarse pressure drives
  discharge only through that physically connected network.
- Production Chromium (software rendering, solver label WASM), 480×270 for
  800 ticks: U-tube high difference 44 → 0 px; pressure-OFF control stayed
  44 px. Both retained 15,520 water packets. Spill 2,497 ON / 2,413 OFF;
  dam gauge 76.0 in solver units. One-pixel sealed control held 20 px in the
  compact fixture; near/deep dam gauges 2/22 in the compact fixture.
- Closed ledger residual: 0 for freezing, melting, vaporizing, condensing and
  weighted hydration/neutralization. Open steam negative control: 6 units
  outbound with 0 residual, explicitly marked not closed.
- Three independent Node processes: snapshot tick 48, zero history or
  pre-load steps, resume through tick 112. Exact control/resume SHA-256
  `6deb96ad2935d886b0bcb64559e8df2664806cebedb982f42b16fe2e396ca6ed`.
- Full local gate: 535/535 tests, 0 skipped, 8/8 puzzles, hygiene and tsc
  clean, kernel 64 files / 0 allowances / 0 errors, production build
  including the new pressure Wasm passed. GameApp.ts: 103 lines.
