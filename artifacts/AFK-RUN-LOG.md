# AFK RUN LOG

基线：`origin/main` 的 `fa0f85e`。Phase 13 已封板；验证口径为 Linux 软件环境，
不以本机数据声称 Windows、4060、手机真机表现。

## 14.1：连通器与质量账本

- 480×270 生产沙盒，Chromium 软件渲染，800 固定步：初始液面 y=108/152。
  开启压力后 y=130/130（高差 0 px）；同起点关闭仍为 108/152（44 px）。
  接水池收到 2,497 格；全图水 15,520→15,520，坝底压力 76 求解器单位。
- 紧凑试验：连通器平齐、封闭隔板负控、压头随深度差、堰口溢流及油液邻接交换通过。
  水冻结、融化、汽化、石灰水合及酸碱中和的封闭权重残差为 0；
  真实蒸汽跨开放边界时，流出 1 个水量子、闭合残差 0，但不标为封闭。
  无法记账的删除和未标定转化均明确失败。
- `scripts/verify-afk-ticket.sh`：hygiene 通过、零反向依赖豁免、TypeScript 零错、
  522/522 单测、0 跳过、8/8 谜题、生产构建成功，GameApp 103 行，未增加图片／音频／字体文件。
  新菜单入口及 A/B 按钮通过生产浏览器复验。

## 14.2：风洞、真实动量与 128 刚体

- 同个文丘里试件实测上游→缩口：平均速度 1.275→3.616 px/tick，投影静压
  4.294→0.325（求解器单位）。归一化散度残差 0.004553；固体面速度峰值 0。
  关风后第 138 步归零，第 550 步活跃分块全部休眠。
- 保持风源不变，关闭机械耦合：烟、火、蒸汽、灰烬、沙及 1,600 格水池的位移有可测差异；
  弹道和刚体受风速度增量分别由 0.366、0.251 降至 0。
- 128 刚体、150 步拥塞：3,096 格石材与 5,760 格水完整保留，14,209 次刚体接触，70 体落定。
  Linux 只计刚体步 P50/P95/P99 3.709 / 7.956 / 9.321 ms，不代表整帧。
  爆炸、约束断裂、饱和拒绝不吞物质及关闭动量负控均通过。
- 全量：530/530 单测、0 跳过，8/8 谜题，规范、边界、类型检查和构建全绿，
  GameApp 103 行，无新增媒体资源。

## Revised six-field Phase 14 closed

See [Phase 14 delivery log](PHASE-14-DELIVERY-LOG.md) for the eight experiment
groups and reproducible instruments. Revised main milestones: 14.0 `3710f2a`,
14.1 `19fa24d`, 14.2 `b43c0fe`, 14.3 `67ecff8`, 14.4 `072dd6d`;
14.5 is the atomic commit containing this entry. Local final acceptance:
570 tests, 8 puzzles, zero-allowance boundary, build and four-tier 1px cold
wall checks. Actual Windows/4060/2080 Ti/phone performance remains untested.

## 15.1 · Authored main-line rooms, physical vaults, shrine stock

- The production `GrammarTower` test found all 11 stamped blueprints in actual
  collision/material raster across 6 biomes. Rejected drafts restored the
  same-seed baseline material SHA and entity list. The new side vault is
  anchored to a reachable standing pose and checked again after stamping.
- First full gate found a real macro fingerprint regression (Flooded organic
  smoothness not exceeding 1.15× Mines). Localized the fix to authored-room
  contours and connector lips; no 9D thresholds changed. 60/60 maps pass;
  blind shape classifier 55/60. Sweep means: Flooded organic 0.456826 vs Mines
  0.384766 (1.1873×); Frozen diagonal 0.181632 vs highest other 0.161775
  (1.1227×). Existing sealed/continuity/density passes retained.
- Four actual fixture positives: thermal/water t7, magnetic t60 (bolt +7 px),
  AC fuse t158, passive Cu–Fe t11 (Jx −0.009582). Ordinary attacks, dry/wrong
  materials, cut bridge, blocked bolt and DC controls stayed closed. Real
  browser E at the shop-floor vault uses a finite sample, not an unlock call.
- Shrine now offers four deterministic stock slots independently of the
  3 free choices. Production Chromium software bought one 9-coin bottle:
  43→34, stock 4→3, 3 choices intact, no page errors.
- Final local gate: 582/582, 0 skipped; puzzles 8/8; hygiene, tsc, kernel
  boundary with 0 allowances, production build passed. GameApp.ts 103 lines.
  No hardware claims; no shader or lighting-pipeline changes in this ticket.

## 15.2 · Physical verbs, state criticals, environmental rewards

- Roll crosses enemy contact for six invulnerable ticks and respects pixel
  walls, a 34-tick recovery and liquid drag. Same fixture travel: dry
  23.850 px; water/oil 12.402 px. Air slam is consumed on the first actual
  ground contact; shielding blocks its hit, brittle/weak supports shed
  matter. Kicks transfer signed momentum and angular impulse to nearby
  targets and existing or extracted rigid props. Same 24-cell mass test:
  ice 6.000, magnet 3.444, iron 3.291, copper 2.883 px/tick.
- A flask can be gathered, carried, carefully poured, picked up or kicked.
  On throw it follows gravity and swept pixel collision. All 24 packets
  survived a 1px-wall impact; five real liquid species preserved co-moving
  state. A jam kept 23 unreleased packets, later depositing them even when
  the particle pool allowed no additional admission.
- The four state×hit criticals have positives and negatives. Oil ignites
  physical fire, a brittle hit lifts actual ice fragments, and arcs use a
  connected conductor. Induction controls compare real AC to settled DC;
  the rare induction affix solves a bounded local pulse, without a new
  always-on full-map field. Rarity/affixes include conditional burn damage,
  brine/oil, wall-fragments and on-kill induction.
- Same-seed actual pickups: direct 4 gold and no supply; environmental
  8 gold plus one pickup granting HP 60→65 and mana 21→39, with the
  existing environment-kill counter incremented exactly once. Breach
  scoring keeps its existing 3× exception.
- First-floor lesson near spawn uses real oil, brine, conductive banks,
  a kickable 24-cell magnet and a load-bearing wood brace supporting stone.
  Verified in five production Mines seeds. Chromium software exercised
  real X input, the V action and finite stock at the installed lesson;
  no page exceptions. Physical phone/Windows hand-feel remains untested.
- Gate: 599/599 tests, zero failures/skipped, 8/8 puzzles, hygiene,
  typecheck, kernel boundary with no allowances, and production build.
  GameApp.ts 103 lines; no shader or external-media changes.

## 15.3 · Ordered spells, the Faraday boss, and true mid-run continuation

- The shrine editor compiles 4–6 ordered slots with explicit hit/timer,
  multi-cast and reversed polarity. Program state is tick/sequence/slot
  ordered: a test fires a triple at tick 6 and its child at tick 18.
  Two trigger layers, 16 actions and a 256-reservation global queue are
  bounded; complete cast mana is paid on admission. Legacy kits and the
  eight puzzle fixtures keep their original input semantics.
- Real field payloads place magnetic anchors, solve local signed
  induction and electrode currents, transfer rail momentum, deposit
  liquid mercury/brine, and run galvanic particles. Wet electrode
  fixture: 17.712185 solver heat and one hydrogen packet; galvanic
  fixture: 0.035807 heat and one dissolved quantum. Polarity reverses
  rigid momentum; dry/glass/wall controls reject or block as intended.
- Phase 2 of the new Faraday boss cannot be entered with DPS: in
  the 1600×960 hall, 110 ticks of repeated extreme damage leave the
  shield intact. Correct eddy, Joule and rigid-impulse samples release
  the three lock types at tick 160; electromagnetic pressure reversal
  and the gas-only counter both work. Tested 58 actual electrolysis
  bubbles, a 42-tick telegraph, and four status-specific elite traits.
  First broad run caught the boss replacing an explicitly selected
  Flooded debug fixture at Depth 8. Campaign boss routing and explicit
  biome jumps are now separate, without weakening the original test.
- Live host checkpoints wrap the existing checksummed PHS3 kernel bytes
  with an independently checked host graph. No initial seed, old input
  history or pre-load steps are passed to the cold OS process. At tick 10
  a timer action, 11 mercury packets, actor occupancy and lore history
  are pending; continuation at tick 43 matches both hashes:
  host `8c72531109ea9de977a857e809d2f3eb2fed32302b463da73f70e2e4cb93fd10`,
  kernel `5ec5ee729402ebb5d54980898fa1ccf0ef37a5e2a3916f1eafbe508cacfca371`.
  Damaged bytes are rejected before swapping worlds. The test packet
  shrank from 9,454,720 to 658,272 bytes after lossless compression.
- Real Chromium software smoke: browser refresh and main-menu Continue
  restored a 1600×960 run at tick 2 with 69 HP, 43 gold and the same
  four-slot program. The old PHS3 constructor tags are retained in
  production minification. IndexedDB single-slot replacement is
  transactional; a failed write keeps the previous checkpoint.
  Windows GPU and physical Android behavior are not certified.
- Final gate: 613/613 tests, no failures/skips, all eight puzzles,
  hygiene/typecheck/kernel boundary with 0 allowances and build each passed.
  GameApp.ts 106 lines; no external art/media or shader changes.

## 16.1 · Procedural actors, material markings, and physical death effects

- Phase 16 art/audio spec was written before production changes.
  The player has a motion-derived gait, arm/aim and recoil poses, seven
  constrained cloak nodes, and bounded move/shot trails. Same cast frame
  is bright without altering hitboxes. Jump stretch 1.191×, landing
  compression 0.840×; opposite actual wind readings move the cape tip
  x=41 versus x=57, and a 1px wall stops it.
- Fixed 480×80 Chromium Canvas2D A/B at identical ticks and 13 creature
  positions: active changing actor regions 0→13; pixels that differ from
  their initial pose 0→728; occupied union 702→1,110. Actual charge/fuse
  signal frames show 156 outlined warning-glyph pixels versus 0 before.
  Two presented white hit frames, four elite glyphs and both Boss
  silhouettes are covered separately.
- All 54 non-air material tokens have deterministic visible microtexture;
  six ecosystem relief palettes and eight geometric accessibility motifs
  remain distinct. Profile toggles change albedo, not raw density/opacity
  or material state. Actual HP deltas and x2/x3 reward events use a bounded
  custom pixel-digit overlay, with no font asset.
- Nine physical death tests cover swept ballistic contact before bursting,
  secondary damage from ice shards, downward liquid and upward acid gas,
  delayed hot ash/embers, crush momentum and rock/smoke, and Boss's three
  pulses, 32 real crystals and 48 collectible coins. A jam retains all 256
  actor/packet slots plus its separate boss reserve without overwriting
  cells. The Boss finish runs nine ticks at 0.25× (~0.6 s in normal play);
  input is still sampled.
- Expanded the real Continue smoke beyond the previous no-body fixture:
  refresh and menu reload now retain in-flight body id 1, 30 material
  pixels, exact pose and vx/vy at tick 2. The resume presentation no longer
  rebinds structural state destructively. This is Chromium software,
  not desktop GPU or Android hardware certification.
- Final gate: 634/634 tests, zero failed/skipped, 8/8 puzzles,
  zero-allowance boundary, hygiene, typecheck and build. GLSL vector
  guard and Chromium SwiftShader linear wall tests also passed on all
  four profiles (12 placements, zero closed samples); real Windows and
  valid GPU timer rows were not certified.

## 16.2 · Stable RC during motion and tiered filmic presentation

- Auto selection now depends on actual RC availability, never on movement.
  The animation budget reduces RC probe count/blur work while retaining
  the same conservative solver. User-selected Legacy and split remain
  available; true framebuffer/context loss still takes the safety path.
- New composite options: hue-preserving filmic shoulder and slow
  desaturation only at extremely bright cores, 6 bounded ecosystem
  grades, material/strong-light dispersion, surface-resolved caustics
  and local refraction shock rings. ULTRA has the 3-pass quarter /
  eighth / quarter HDR glow chain; HIGH has a 2-pass chain; BALANCED
  and LOW skip the expensive post effects.
- Actual ES 3 llvmpipe readback: all 6 grade results differ, liquid
  caustic delta 0.274658, shock ring delta 0.161133 with zero out-of-ring
  delta, cold-wall negative unchanged. Mixed-color high-energy glow,
  glass/ice/strong-source dispersion and bright-core gamut also passed.
  Existing SSR software readback still has non-liquid delta 0,
  water peak delta 0.664917 and oil 0.648560.
- Matching Chromium SwiftShader D/W/X run, jet, dive and landing plus
  16–28 ms scripted rAF jitter: actual auto RC composites per tier
  33/34/33/34, Legacy 0/0/0/0, matched physics/camera, zero spontaneous
  context losses or GL errors. A separate real WEBGL_lose_context event
  reported lost, then recovered to 4 actual Legacy composites with
  GL error 0. This is not a hardware FPS benchmark. See
  [motion summary](phase16-motion-summary.json) for exact counters.
- Final gate: 636/636 tests, zero failures/skips, 8/8 puzzles, clean
  hygiene/boundary/typecheck/build. GLSL integer-vector guard and
  12 SwiftShader linear closed/open wall cases passed across all
  four tiers: closed 0, open positive. Hardware GPU timing not certified.

## 16.3 · Causal sensory director and unfaded spatial-audio audit

- One bounded tick/sequence presentation FIFO delivers local criticals,
  six death signatures, explosion/pressure effects, structural events,
  charged rail impulses, true hydrogen flash and Boss phase events.
  Nearby repeated observations may coalesce in a spatial cell;
  distinct effects/positions no longer overwrite one global strength
  slot. The same event drives the local optical shock, a bounded
  hit-stop and the matching panned/reverberated voice/duck envelope.
  No heat solver or WASM behavior changed; hydrogen uses an existing
  observation lane with a material cause, not a new wire array.
- Three focused controls passed: matched FIFO sequence/voices for
  spatially separate same-tick effects, bounded overflow plus reentrant
  drain, and an actual hydrogen conversion versus air/ether controls.
- The production mixer and unmodified 24-track score library rendered
  326.512 s of original stereo in Chromium 143 OfflineAudioContext.
  Reporting used the same unfaded f32 PCM bytes for SHA, sample peak,
  4× true peak, clipping and EBU R128. 9 true room impulse captures
  retained the convolution tail after the space-switch settling period.
  In 18 burst/concurrency stress cycles: sample peak −1.620 dBFS,
  4× true peak −0.568 dBTP, −11.5 LUFS and 0 clipped samples.
- P3's 104 ms music-only gate includes a 3 ms ramp; post-return music
  and its wet lane are exactly zero for 4,454 stereo frames
  (100.998 ms), while world RMS stays 0.278484 and master 0.256497.
  Eight audit channels are simultaneously rendered; the captured
  stereo master matches the normal destination with max error zero.
- Production Mines plaque control: real D/A crossing produced
  17 readable frames and zero cue/archive activation. Trusted E
  opened 勘探残牌 · 编号 014, stored MINES, and activated the actual
  plaque score cue. See [raw PCM summary](phase-16-audio-audit.json).
  Audition media and third-party audio are not shipped.
- Final gate: 639/639 tests, no failures/skips, 8/8 puzzles,
  clean hygiene/typecheck/boundary/build. GameApp.ts remains 106 lines.
  No shader or external-media changes.

## 16.4 · Accessible controls, explicit privacy, cross-layout E2E

- Desktop: remappable and persisted input, safe reserved/duplicate keys,
  releases on key-up/blur, analog Gamepad API, action edges and neutral
  re-arm on unplug/visibility changes. Trusted browser key Q after remap
  moved x=120→112.73; actual pointer casting raised 0→1 cast, and both
  released. Accessibility toggles persist and synchronize between main
  and pause menus. Reduced motion suppresses screen displacement, zoom,
  strong white strobes and cosmetic hit-stop without hiding real windups.
  Controller regression emulates standard Gamepad API, not a real pad.
- Both 844×390 and 390×844 actual Chromium touch: 14/14 play controls
  fully on-screen, individually hittable and no bounding-box overlap.
  Three concurrent pointers moved x=1036→1043.75, flew y=500→491.36
  and fired one cast. Real roll, dive/landing, kick and active plaque
  read/archival passed. Real pause/resume, dungeon sandbox paint and
  return, 113 free-sandbox deposited pixels and 2.162× pinch without
  accidental strokes. Three lost pointer captures and real touch cancel
  clear held state. Simulated native-pause bridge cleared controls; a
  physical Android OS app switch remains unverified.
- All three desktop/landscape/portrait browser reloads used the actual
  Continue control (desktop click or touch). The same 1600×960 run came
  back at tick 2, 69 HP, 43 gold, identical program and flying body
  id 1 (30 px) with exact pose/velocity. Zero page errors. The test seeds
  a known save fixture but does not bypass the router, IndexedDB, or
  player action to resume it.
- Privacy on a fresh HTTP profile: **0** capability HEAD/POST requests
  by default. Opt-in/revoke before discovery scheduling: 0 stale
  requests. Held capability discovery aborted; 0 queued POST deliveries
  from that attempt. Two explicitly opted-in POST attempts also aborted
  on revoke; all endpoints intercepted locally, no external dataset.
  Reloaded exported journal: 0 events. See
  [privacy evidence](phase16-telemetry.json).
- All desktop/mobile data, exact fixture trajectories and limits are in
  [cross-layout evidence](phase-16-e2e.json). Chromium renders via
  SwiftShader; this is not an Android or Windows hardware claim.
- [Naming and license checklist](../docs/BRAND-AND-LICENSE-CHECKLIST.md)
  inventories 66 dependency records and documents package/signature/
  offline-origin migration. No package/version, applicationId, asset,
  deployed origin, or project license changed.
- Final gate: **647/647 tests**, zero failures/skips, **8/8 puzzles**,
  hygiene, TypeScript, zero-allowance boundary, production build, GLSL
  integer-vector guard and four-tier 1px readback: every blocked sample
  0, every open sample positive. GameApp.ts 106 lines. Zero new external
  image/audio/font files since fa0f85e.

## Closure · Revised Phase 14 through 16.4

Phase 13 remains frozen at fa0f85e. The three committed delivery ranges:

- 14.0–14.5: 3710f2a, 19fa24d, b43c0fe, 67ecff8, 072dd6d, 8c38542.
- 15.1–15.3: 2567d2d, 2530f86, eb071eb.
- 16.1–16.3: f5cbe43, 70d9855, caa3e93; 16.4 is this commit.

See the [eight measured Phase 14 gates](PHASE-14-DELIVERY-LOG.md#phase-14-closure-eight-experiment-groups),
[matching RC motion controls](phase16-motion-summary.json),
[unfaded spatial PCM proof](phase-16-audio-audit.json), and
[desktop and mobile E2E](phase-16-e2e.json). Build and software/browser
validation are complete; product name and LICENSE remain for the owner.
Windows D3D11 (2080 Ti / 4060), a physical gamepad and Android phone
stay explicitly outside the hardware certification.
