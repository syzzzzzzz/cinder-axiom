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

## 14.2 · Wind/rigid coupling and actual blast-driven water

- Fixed a fan-only guard in the liquid/powder surface transport path. Now a
  propagating blast right outside the laboratory can transfer momentum where
  its front is actually present. A/B disabled only mechanical coupling:
  upstream wind field survived in both, ON transferred 115 water moves,
  outward total 82 px on the left and 118 px on the right; OFF transferred
  zero. Both retained 96/96 water parcels.
- Venturi speed 1.2750 → 3.6162 px/tick and static pressure 4.2938 → 0.3251
  solver units. Normalized continuity defect 0.004553; blocked-face speed 0.
  Fan off: exact zero velocity at +138 ticks and 100% sleep by +550.
- 128 active rigid bodies for the congested run: 14,209 pair contacts,
  70 settled; all 3,096 stone and 5,760 water cells conserved. Dedicated Linux
  rigids-only timing P50/P95/P99 = 3.813/7.457/18.897 ms. This is not frame
  latency or a hardware 60 FPS claim; the tail exceeded 16.67 ms.
- Full local gate: 536/536, 0 skipped; dedicated wind/rigid tests 9/9; 8/8
  puzzles; hygiene, type check, zero-allowance kernel guard and build passed.
  GameApp.ts: 103 lines.

## 14.3 · Quasistatic electric and magnetic coupling

- Strictly no 1 px dielectric current across all four tile offsets, including
  independent, opposite-polarity paths in the same tile. Hot solder bridge:
  initial current 34.8387 solver units, 205 temperature units peak, first
  open at tick 332 and final downstream current 0. Low control stayed solid
  with current 0.096774. Electric solve uses the native weighted coarse solve
  plus fine correction where connectivity requires it.
- The stone-wall case pulled a loose iron packet from x=34 to x=28 and gave
  an iron body vx=-3.7434 px/tick; magnet-off packet and body stayed unchanged.
- Falling-magnet actual rigid case, equal starting body: copper terminal-window
  mean vy=1.5088 vs glass 3.7400 px/tick; copper deposited induction heat
  2359.1860 and reached 23 from 20, glass energy 0 and stayed 20. Eddy sheet
  uses full conducting stride-4 cells; sub-cell conducting foils are not
  treated as an eddy sheet. Electric insulation uses fine connectivity.
- Across intact aerogel: AC first boiled water at tick 198, iron peaked at
  359 solver temperature units, nonzero flux rate; DC remained at 20 with
  0 flux rate and 0 eddy heat. Engine does not model SI-certified lab hardware.
- Reversed B or current gave +3 → -3 px/tick in the game slider, no external
  B control -0.00421 from its self field. Mercury centroid +8 / -8 / 0 px for
  +/-/no external B respectively, 36/36 parcels in each. Charged particle
  deflection preserves speed and reverses with field polarity.
- TS vs actual Rust/Wasm, 24 electric and 24 magnetic ticks exact. Three
  independent WASM Node processes, no history or pre-load steps: snapshot
  tick 20, final tick 42 byte-exact SHA-256
  `452b7a1d5bf2d7627702794e6e8b76179b1310368e0e9bec07413e13cbd0cd84`.
- Full local gate: 557/557, 0 skipped; 8/8 puzzles; hygiene, tsc, zero-allowance
  kernel boundary and production build passed. GameApp.ts: 103 lines.

## 14.4 · Deterministic electrolysis and passive galvanic loop

- Fixed integer face-charge accumulation; only a connected bath with sufficient
  local potential difference can pair cathode and anode charge. First water H₂
  at tick 8, rising from y=13 to y=0. Real spark combustion converted two gas
  parcels to steam with a pressure pulse. Trial: 19 water and 3 brine conversions,
  0 below threshold; retained oxygen 288 quanta in the water trial. Each water
  reaction debits 18 thirds-of-grid-mass quanta, issuing 2 H₂ + 16 oxygen
  quanta. The cathode deposits a local coarse base excess, which can neutralize
  contacting acid. Oxygen beyond local saturation is reported as escaping.
- Cu/Fe in ion solution, no external terminals: wire current peak 0.01018217,
  positive Joule microheat 0.0000207353, two actual iron pixels dissolved into
  the brine carrier. Cut wire and same-metal controls: 0 current, heat, and
  dissolution. Open voltage 0.78 with zero current; signed source work and
  wire heat also verified in separate acid and brine fixtures.
- Three distinct WASM Node processes, zero history/warmup, cold tick 17 →
  tick 38 with electrolysis and induction active: exact SHA-256
  `e02728aaa5f8e90137412e57b64923b192a37dbb98715ee58643501fc3801091`.
- Full local gate: 563/563, 0 skipped; 8/8 puzzles; hygiene, type check,
  zero-allowance kernel boundary and production build passed. GameApp.ts 103.

## 14.5 · Unified observation, labs and performance gate

- Probe panel: CH1–4 point fields, signed L1–2 total current, R1–2 signed
  magnetic flux/rate, regional mass check and synchronized instrument traces.
  Presets 22/23 and optional V/J/Bxy/Bz layers work with F1 closed. Production
  Chromium SwiftShader verified control and layer drawing, 390×844 layout,
  old wind/pressure controls and zero page errors. R1 live check residual 0.
- Independent process repetitions matched CSV and SHA-256 files byte for byte.
  Six-field manifest: 6 experiments, 1520 rows,
  `0cc1a7db29633db245138216ccd7955159ae68c924ea14b3edda189cb4d87ba1`.
  Communicating/sealed controls: 2 experiments, 12800 rows,
  `59527fdcc44132c403e74101acc0791519bc1ceefe9c8a975d3c152e4d5bcfab`.
- Native backend parity remained exact over 24 electric + 24 magnetic steps
  after optimization. The two-process 17→38 cold continuation plus separate
  control (zero history/warm-up) also remained exact:
  `027901de7aa268e499e3a5d426d6d5b56ece4779b57ab5bacc88d915be6f1ccc`.
- Fixed eight-bank 480×270 active fixture: median-of-three CPU full-step P95
  **38.9895 → 16.2268 ms** using active electric face filtering, exact fine
  warm starts and exact-source magnetic memoization. All three final P95 values
  remained under 16.67 ms; worst measured P99 31.21 ms. No GPU or FPS claim.
  No-EM P95 vs sealed baseline: FROZEN_VAULT 4.168→4.426 ms;
  sparse 0.138→0.114 ms; furnace 10.689→11.758 ms (new blast-to-liquid work
  retained; not an assertion of identical performance). Detailed samples:
  [phase-14-performance.json](phase-14-performance.json).
- Final local gate: 570/570 pass, 0 fail, 0 skip; 57 phase-specific tests;
  puzzles 8/8; hygiene, boundary 0 allowances, explicit type check, full build,
  GLSL integer guard passed. Four quality tiers: 1 px cold wall blocked
  readback 0, open readback positive, no context loss, Linux SwiftShader.
  No Windows D3D11 / discrete GPU / physical phone performance claimed.
  `GameApp.ts` remains 103 lines.

### Phase 14 closure: eight experiment groups

| Gate | Measured result |
| --- | --- |
| 1 · Communicating fluids / ledger | 44→0 px, 15520 water parcels retained; sealed control stays unequal, weighted phase/chemistry closure residual 0 |
| 2 · Wind and structure | 1.275→3.616 px/tick, static pressure 4.294→0.325, solid-face leakage 0; 128 rigid bodies; 96/96 blast-driven water parcels retained |
| 3 · Circuit and fuse | 1px dielectric current 0 at four offsets; fuse opens at tick 332, post-open 0; low control intact |
| 4 · Attraction through stone | grain x34→28, body vx −3.743; magnet-off held |
| 5 · Eddy brake | copper 1.509 vs glass 3.740 px/tick, copper +3 solver temperature units; glass induction 0 |
| 6 · Aerogel induction | AC boils water at tick 198; DC induction heat 0 |
| 7 · Crossed-field force | slider +3/−3 px/tick; mercury centroid +8/−8/0 px with 36/36 parcels |
| 8 · Electrochemistry and persistence | first H₂ at tick 8, low-voltage zero; Cu/Fe peak current 0.010182 with two Fe parcels converted; open/same-metal zero; cold continuation exact |
