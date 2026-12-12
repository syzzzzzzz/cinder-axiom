# Phase 13.0a / 13.0b：基线与音频依赖验收

这两个工单已落在主分支历史中。本记录复验已有实现，不代表 Phase 13 整体验收。

## 13.0a：基线与目录

以原始 v2.3.1 OST24-Mobile 源码 `8b2544b` 和仓库导入提交
[`7bba4c6`](https://github.com/syzzzzzzz/cinder-axiom/commit/7bba4c6) 比较。
分别运行 `git ls-tree <commit> -- src tests android`，两个仓库三个目录的 Git 树对象一致。
树对象比对覆盖其中所有受跟踪文件的路径、模式和内容。

| 目录 | 导入文件数 | 两端相同的 Git 树 |
| --- | ---: | --- |
| `src/` | 336 | `60576807aeb9d38389e47bfa9b5b711e8505a1e0` |
| `tests/` | 116 | `29225874ee9a082ba77e662a3b5dcbea4763086b` |
| `android/` | 5 | `ccf643195cbb69a0da36e9e575e73a4d1f71bdf5` |

另从导入提交独立导出源码运行 `npm run build`，通过。
至本次复验提交前，Android 目录与锁文件相对导入基线均未变化。
锁定的直接开发依赖为 Playwright Core 1.57.0、TypeScript 5.9.3、Vite 7.3.8；
此处仅盘点已锁定依赖，不声明许可证已审定。本工单不修改品牌、包名、APK applicationId 或 LICENSE。

## 13.0b：材料事件与音频边界

代码提交 [`6c29325`](https://github.com/syzzzzzzz/cinder-axiom/commit/6c29325)
修改 6 个文件（+210 / −13）。`SimulationEngine` 改为依赖核心层 `MaterialChanges`，
音频从核心事件读取，不再由核心导入音频。融冰、冰碎、晶石碎和木断的原有计数、坐标和音频接口保留。

`check:hygiene` 执行 TypeScript 静态边界检查，使用模块解析检查别名、重导出、类型和静态字符串动态导入。
现有主分支的生产检查不传遗留例外。另在临时目录回填原始反向导入，检查器实际报出：

```text
kernel host dependency: src/core/SimulationEngine.ts -> src/audio/MaterialAudioFrame.ts
```

## 复验结果

复验固定在 [`b50bbbc`](https://github.com/syzzzzzzz/cinder-axiom/commit/b50bbbc)，
Linux、Node 24.24.0、npm 11.21.3，有 Chromium、FFmpeg 和 Python EGL 夹具。
本地复用锁定依赖；独立的 [GitHub Actions 运行](https://github.com/syzzzzzzz/cinder-axiom/actions/runs/48937815749) 使用 `npm ci`。

四条命令全部以状态码 0 退出。关键输出节选（谜题按每关 JSON 字段摘录）：

```text
$ npm run check:hygiene
Hygiene: 309 files; largest src/gameplay/DungeonLab.ts (450 lines); longest code line 120 columns; 0 unreachable.

$ npm test
ℹ tests 500
ℹ pass 500
ℹ fail 0
ℹ skipped 0

$ npm run verify:puzzles
"passed": true,
id 1: "pass": true
id 2: "pass": true
id 3: "pass": true
id 4: "pass": true
id 5: "pass": true
id 6: "pass": true
id 7: "pass": true
id 8: "pass": true

$ npm run build
✓ 339 modules transformed.
✓ built in 1.57s
```

`GameApp.ts` 为 102 行；未改变游戏代码。

## Rust 工具链

默认 PATH 找不到 `rustc`、`cargo` 或 `rustup`。启用本机已安装工具链后，实测：

```text
rustc 1.100.1 (20ddd0171 2026-11-25)
cargo 1.100.1 (3acc79c0c 2026-11-05)
wasm32-unknown-unknown
x86_64-unknown-linux-gnu
wasm-pack not installed in this toolchain
Wasm SIMD smoke: [3,6,9,12]
```

独立的无依赖 crate 通过 `cargo build --offline --target wasm32-unknown-unknown`，
启用 `+simd128` 后生成的模块在 Node 中通过四通道加法检查。只证明工具链可用，
不证明生产引擎已接入 Rust、跨端状态一致或更快。全量恢复、事件队列及后续阶段不在本次验收范围。
