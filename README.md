# 熔序 / Cinder Axiom

用 TypeScript、WebGL2 和 Web Audio 制作的离线炼金地牢。肉鸽、物理谜题和开放沙盒共享材料与反应引擎：油浮在水上，闸门断裂后液体会流到下一层，火花会点燃实际流到那里的燃料。

## 快速开始

使用 Node.js 22.12+，进入仓库根目录：

```sh
npm ci
npm run dev
```

从大厅进入标准地牢、八关炼金谜题或上帝沙盒。进入生产网页用 `npm run build` 后 `npm run preview`，不要直接双击 HTML。受支持的浏览器会用 WebGL2；Android 需要 Android 8+ 和支持 WebGL2 的系统 WebView。

- **肉鸽**：A/D 移动，W / 空格推动，Shift 翻滚，左键施法，E 交互，R 快换弹仓。结构改装在装配终端、工坊或圣山；野外换弹仓不需要工坊。
- **触屏**：左下空白处即可起推，拖出圆圈也能移动。点射自动瞄准附近可见敌人，拖动手瞄，长按连发；挖掘仍需按住 0.2 秒。
  在「暂停 → 触控 · 摇杆位置与点射」中可拖动保存摇杆位置、切换固定模式或关闭自动索敌。
- **沙盒**：按 F2 切换热成像、风压等科学视图；按 F1 看实际渲染后端。拖入风机和探针可做[文丘里实验](docs/v23-wind-tunnel.md)。仪表的值是内部模拟量，不是 SI 校准。
- **存档**：地牢续玩经过完整模拟快照和宿主状态恢复，不把重放输入或重新生成地图当作继续游戏。核态格式与诊断命令见 [PHS3 说明](docs/PHASE-13-COLD-CHECKPOINT.md)。
- **资源**：[活态生命、气囊、热容与弹仓](docs/LIVING-RESOURCES.md)列出了取材规则及其适用场景。

## 2.3.2-rc.9 战斗密度扩容

- 在已经完成布置的真实地牢里增加后段战斗群，优先填补长主线空档，再扩充核心房与可选支路。
- 保留首层前两组教学战斗、物资、物理装置和安全工坊；后段编队按可战斗空间逐层增加。
- 同种子实测首层矿道 23→40、水淹 20→39、酸蚀 19→35、铸造 18→32、冰封 15→37、晶厅 22→39；二层水淹 20→50，三层冰封 21→60。
- 不制造不可达的敌人位置，不改变地图材料来凑数量；目标数量是弹性预算，狭窄地图少于目标。
- 新位置搜索仅发生于生成阶段；云端样本的额外开局开销约 0.37–1.51 秒，非手机性能认证。

## 2.3.2-rc.8 动线、实物探索与开局火场

- 普通 1–3 层优先走可站立的缓坡与短落差，主线进入生态核心地标；有实际回接支路、地区往返任务、隐藏密室。
- 远端回廊的钥匙架和锁箱是两个真实对象，需要实际松扣、取钥匙与开箱。窄廊内的挑战锁不会额外堵住走路路线。
- 对能抵达却难以返回的地区使用可站立的备用下降门，主线出口仍可使用，第 3 层仍进入法拉第 Boss。
- 初始主手拥有受控输出，油、盐水、铁屑等载荷使用真实库存；持续燃烧依赖燃料、局部含氧量与已释放热量。
- 完整探索目标是约 15 分钟值得玩的内容，不强制延长通关时间；自然实玩时间须单独验证，不能由布置点数推算为验收通过。

生成与物理验真边界见 [rc.8 动线说明](docs/RC8-JOURNEY-FLOW.md)。

## 2.3.2-rc.7 试玩品控修复

- 第三层法拉第熔核的线圈、节点维修与磁锚使用同一个情境交互入口，手机无需外接键盘。
- 未命中的铁屑作为脱离物料沉积；喷口遇到真实堵塞会停发或使用同一喷口内的空闲通道，不凭空抹除材料。
- 横屏拾取按钮显示物品和替换槽；死亡页面先展示死因与重开操作；气压/耐力提示及弹仓余量区分实际资源。
- 升华至少提供当前装备适用或通用的选项，并标出其他槽位对应强化；待选强化可随 PHS3 续玩。
- 自动画质计入真实前台长帧，手动锁定保留；硬件认证要求完整双腿及有效 GPU 计时样本。

测试边界与可复现命令见 [rc.7 专项说明](docs/RC7-PLAYTEST-FIXES.md)。

## 2.3.2-rc.6 玩法扩展

第 7 至 9 层依次进入超导真空井、高压卤水裂渊和余烬硅玻璃炉膛。第 7 层尽头的帕斯卡闸压巨构可以通过破阀、急冷、短路或落石削弱。试着在第一层修好测绘师的信标，再到第三层寻找同频的档案门。

点击或按空格补全对白，再按一次换句。按 Esc 或点击「跳过」立即结束演出。「设置 · 辅助显示」中可关闭重复开场的自动略过。玩法、存档和验收命令见[深渊扩展说明](docs/ABYSS-RC6.md)。

从选项切换到 English，或使用 `?lang=en` 打开英语界面。切换时重新载入页面，默认简体中文。
当前覆盖主菜单、主要 HUD、装配台和常用提示，剧情与部分实验室文本保留中文。
地面 F 和按住 Shift 后的 F 立即结算。空中按 F 再按 ↓ 有 100 ms 组合窗口。详见[输入验收](docs/INPUT-CHORDS-PLAYTEST.md)。

浏览器脚本须等待 `await window.__GAME_API__.startRoguelike(seed, options)`。
生成中可读取 `getState().loading`。性能复测见 [rc.5 说明](docs/RELEASE-2.3.2.md)。

## 源码索引

| 入口 | 职责 |
| --- | --- |
| [src/game](src/game/) | 应用装配、输入、存档和生命周期。 |
| [src/core](src/core/)、[src/physics](src/physics/) | 像素材质、温度、风场、电磁和结构。 |
| [src/gameplay](src/gameplay/) | 地牢生成、职业、模块武器、敌人、奖励和 Boss。 |
| [src/render](src/render/) | WebGL2、光场、材质与摄像机。 |
| [src/audio](src/audio/)、[src/ui](src/ui/) | 程序化配乐、交互和战斗 HUD。 |
| [crates](crates/)、[tests](tests/)、[scripts](scripts/) | Rust 热通量与场求解器，以及可重复构建和验收工具。 |
| [artifacts](artifacts/)、[docs](docs/) | 历史报告和设计文档；阶段号不是当前版本，也不能作为本次验收证据。 |

## 工程与验收

```sh
npm run check:hygiene
node scripts/check-kernel-boundary.cjs
npx --no-install tsc --noEmit
npm test
npm run verify:puzzles
npm run build
```

`npm test` 的实际通过数以本次终端输出为准。装本机 Chromium 或执行 `npx playwright-core install chromium`；
已有安装可用 `CHROMIUM_PATH` 指定。正式发行要实际测试 `dist`，从签名 APK 解出的资源也可用同一批浏览器脚本复验。软件 WebGL2 结果不等于显卡性能，也不等于 Android 手机安装、声音或真机帧率证明。

复现发行流程请使用 Linux CI（Ubuntu 24.04、Node.js 24、Rust 和 `rustup target add wasm32-unknown-unknown`）。
Windows 缺少该工具链时可使用普通构建的 TypeScript 后备，严格发行构建必须有 Rust 目标。
在未提供 Linux EGL/GLES 环境的 Windows 主机上，三项原生帧缓冲读回测试会跳过，须由具备环境的主机补测。

原创内容保留现有权利。参见 [LICENSE](LICENSE) 与[第三方许可清单](NOTICE)。

## 正式发行与测试包不得混用

- UI 与正式 APK 应用名为 **熔序 / Cinder Axiom**，npm 包名为 **cinder-axiom**，Android 正式应用 ID 是 **com.cinderaxiom.game**。
- Android QA 产品用 **com.cinderaxiom.game.qa** 和 **熔序 / Cinder Axiom · QA**，单独存档。旧版兼容安装要用 [Android 构建说明](android/README.md) 对应签名与参数；不声称不同 ID 的应用自动迁移存档。
- 发行版本来自 `package.json` 与锁文件，产物前缀为 `cinder-axiom-<version>`。正式 APK 不含原生或网页 QA 导出桥。
- 正式构建执行 `npm run build:release`，需要 Rust 的 `wasm32-unknown-unknown` 目标；打包器拒绝缺少外置模块或用错 QA/Release 的网页产物。存在 `.wasm` 文件只是文件证据，是否执行要以实际运行时原生调用计数为准。
- 从 Git 工作树执行 `python3 scripts/package-release.py release`，归档当前已追踪源文件和经验证的正式 `dist` 文件，附 UTC 时间、命令和哈希。可选 `--report` 必须是与 `distSha256` 对应的已通过报告；不传报告只证明包体完整，不宣称验证已通过。
- [Android 试玩说明](ANDROID-PLAYTEST.md)包含 QA 操作和手机复验。签名私钥、私有测试记录、个人存档都不在仓库和交付源码中。
