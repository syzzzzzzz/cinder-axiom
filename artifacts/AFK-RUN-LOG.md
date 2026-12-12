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
