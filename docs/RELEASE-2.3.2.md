# 熔序 / Cinder Axiom · 2.3.2-rc.5

## 进入地牢

- 生成地形、通路、布景、校验与密室时显示阶段提示，并在任务间让浏览器处理输入和绘制。准备期间暂停世界推进与自动存档。
- 在固定种子 `fixed-seed-1` 的同步生成路径中，耗时集中在通路校验和地形写入。生成器没有循环调用热求解器预热。保留原有初始温度、逐步热传导和随机数顺序，复用导航数据并优化地形清空。
- 首次受伤时，血条的重复渐变曾导致 GPU 栅格化停顿。可恢复伤口改用双色实填，伤口数值和恢复规则不变。
- 自动存档在同一模拟刻捕获独立副本，交给 Worker 校验、编码与压缩。失败时保留上一次有效存档。
- 旧自动化脚本需要改为 `await window.__GAME_API__.startRoguelike(seed, options)`，可用 `window.__GAME_API__.getState().loading` 查看过渡状态。

## 交互与渲染

- 默认地面踢和冲刺踢不等待组合窗口。空中下砸的优先级与 100 ms 组合规则见[输入说明](INPUT-CHORDS-PLAYTEST.md)。
- 主菜单背景模拟上限 20 Hz，画面跟随浏览器刷新。探针光度程序纳入预热，共 13 个程序。单测模拟 KHR 扩展两次未完成、第三次完成的路径。
- 电场邻接查询显式检查边界。英语入口与主要界面字典位于 `src/i18n/`。原创部分保留现有权利，详见 [LICENSE](../LICENSE) 和 [NOTICE](../NOTICE)。

## 构建和计时

发行复现使用 Linux CI（Ubuntu 24.04，Node.js 24），安装 Rust、Cargo 及 `wasm32-unknown-unknown` 标准库。

```sh
npm ci
rustup target add wasm32-unknown-unknown
npm run build:wasm
npm test
npm run verify:puzzles
npm run build:release
node scripts/verify-release-wasm.mjs dist
node scripts/verify-boot-shaders.mjs
node scripts/verify-entry-budget.mjs
```

Windows 未安装目标时，普通构建可降级为 TypeScript，严格构建会拒绝缺失的 WASM。缺少 Linux EGL/GLES 环境时三项原生读回测试跳过。
应在配有相应驱动与 Python 依赖的 Linux 主机补测。不同编译器版本或平台生成的字节可能不同。

进层指标分开记录调用到就绪的总耗时、最长主线程任务和帧间隔。500 ms 预算针对最长任务。环境变量 `ENTRY_CHECK=1` 启用超预算失败检查，默认只报告结果。
使用 `FLOW_DIST` 切换基线目录，指定 `CHROMIUM_PATH` 选择浏览器。对比时保持同一台空闲机器、窗口、渲染后端和种子。
行走测试包括首次自动存档附近的帧，需同时查看 P95、P99 与最大值。软件渲染结果不能推算手机帧率。

## 标准路线

- 开屏「开始下潜」直接从 Depth 1 起步；仅可恢复的存档才显示「继续下潜」。
- 角落入口可定种子、选择初始流派、开启实验室或修改设置。
- 常规局第 1 层的精英和物理密库掉落部件及带物理词缀的遗物。拾取遗物可立刻改换当前手持，不会销毁模块框架；在安全工坊重组或装入序列，野外只能快换弹仓。
- 第 3 层先探索正常关卡，抵达出口后进入法拉第牢笼。同层击破牢笼才可到圣山，随后进第 4 层挑战聚合炉心。深渊的强化法拉第仍保留独立配置。
- 第 4 层胜利后，从核心出口打开选择面板。主动归档会结算标准胜利；选择继续则保存装备与零件进入 Depth 5，不先播放标准胜利结局。

## 包名与验收边界

- 网页和源码名称 `cinder-axiom`；正式 Android `com.cinderaxiom.game`；QA Android `com.cinderaxiom.game.qa`，QA 包名可并存，正式包不含 QA 桥。两包使用 Release 签名与双向横屏方向声明。浏览器版仍可竖屏操作。系统对大屏窗口的方向策略可能和手机不同。
- APK 解包后的 Chromium 测试检验装入 APK 的前端字节，并非物理 Android 安装或真机帧率测试。签名和 Android 清单由 SDK 单独验证。
- 四层存档 E2E 使用真实生产工厂和正式 Continue + IndexedDB 流程。为控制测试时长，测试明确定位玩家到关卡内目标，并对 Boss 投入受控伤害刺激；不会替换工厂、修改楼层或强写 Boss 阶段。三个法拉第节点、磁锚反制、武器/零件、存档以及门控均用实际机制。
- Release 要求三份经 Cargo 编译的独立 WASM。浏览器测到本机调用才判为验收，开发环境可使用明确标注的 TS 后备。详见 [WASM 构建](RELEASE-WASM.md) 和 [Android 打包](../android/README.md)。
