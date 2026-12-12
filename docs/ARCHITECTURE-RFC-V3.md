# 一核双端 · 架构 RFC V3

状态：审计与提案。基线：MiniNoita v2.3.1 OST24-Mobile，原始提交 8b2544b。行号均指该提交。
源码导入副本已通过 hygiene 和 TypeScript/Vite 构建；原交付 485/485 项与 8/8 谜题是历史证据。
本次审计不以 RTX 4060 笔记本数据自居，也未拿软件 WebGL2 代替 Windows D3D11 或安卓真机。
产品线保持纯代码资源：基础源码未跟踪图片、录音、字体文件。新图形和音乐均用程序化生成；
可选外部音频协议是旧兼容功能，不是本项目发行依赖。若后续选择去除外部接管，单独改 API 并文档化。

## 1. 现状，不把需求假设当成事实

| 问题 | 证据与结论 |
| --- | --- |
| 模拟依赖声音和成就 | src/core/SimulationEngine.ts:1,39–47,60–71 从音频模块构造固定素材声音槽位；src/core/Chemistry.ts:1–4,45–71 直接触达图鉴和点火时钟；src/core/Combustion.ts:4、src/core/GasAdvection.ts:1、src/core/ElementReactions.ts:2、src/physics/ParticlePool.ts:1、src/physics/SteamPressure.ts:1、src/physics/AtmosphereField.ts:2 同向泄漏。src/core/DepthGradient.ts:1–21 对玩法 BiomeId 的反向依赖虽为 type-only，仍需移边界，按行传环境系数。 |
| 图鉴观察会进入热循环 | src/core/ThermalEngine.ts:1–3,207–246,289–305 内层金属面调用 ThermalWitness；后者在 src/progression/ThermalWitness.ts:21–42 扫连续金属、读温度并更新 Map。不能让取证结果影响物理。迁移时保持具体触发时机，用同种子同世界绑定/不绑定做物理哈希对照，再单测解锁行为。 |
| 11 个蓝图并非没写 | src/gameplay/RoomBlueprints.ts:4–224 写好 11 个，:266 选择器；src/gameplay/MacroTiles.ts:13–17 的旧路线已用它们。实际通常走 src/gameplay/MacroTower.ts:14–24 的 grammar 分支，只有显式 landmarkId 才走旧章；src/gameplay/GrammarTower.ts:45–59 正式路线 blueprintIds 只标生态，49–50 的随机候选 pop 放装置。要修的是生产路线拓扑生成与覆盖率，不是删除旧实现或用测试伪造出现率。 |
| 移动更换光照算法 | src/game/SceneView.ts:257–268,293–297 将相机移动／喷气及帧耗时给 LightBudget；src/render/LightBudget.ts:2–3,14–26 移动态针对 BALANCED/LOW/未定档续期 180 ms，4 个慢帧的 750ms 分支可跨档触发。src/render/WebGLRenderer.ts:79–82,327–343 auto 才选 Legacy 八射线，显式 RC 不会因 motion 切换；351–380 的真实光照故障回退另算，416–440 也有 motion 后处理变化。Phase 16 解耦 RC 分辨率预算与算法切换；失败仍可回退，但必须可见可测。 |
| 4060 的 thermal 不是一条 kernel 计时 | src/core/SimulationEngine.ts:386–389 把 FieldCadence.input 和 ThermalEngine.step 包在一起；src/core/ThermalEngine.ts:188–246 展开活块并扫东/南面的守恒通量，259–312 写温度、深度环境、潜热、相变并标记邻域；321 起有跨块边缘唤醒扫描。图鉴活跃时有额外旁路。报告的 ~11.87 ms 属现场线索，源码不能证明哪个占最大。固定 FROZEN_VAULT seed、视窗、图鉴状态和相同输入先拆计时，再决定 SIMD；不能只截最小空场。 |
| 音频多项已修，不要重做回归 | src/game/GameAudio.ts:150–179 已读可见敌人与距离；src/audio/MusicEngine.ts:26–34,132–135 已接音乐 cutoff；src/audio/ScoreRegistry.ts:56 公开曲库。已交付 24 首、24 个非静音、P3 音乐专用 104ms 气口、独立音效不掉；最终最坏并发表 −1.14 dBTP、−12.0 LUFS，无削波。独立曲目读数不能证明手机转场不掩蔽。代码里的动态材质事件仍挤在固定汇总槽，不能表达一次 tick 的全部 spatial hits；没有统一的声画导演。Phase 16 先验证母带顺序与真实路由，不重复配乐或并联鼓。 |
| 同意/持久化 | src/telemetry/TelemetryClient.ts:53–59 缺省是启用，74–84 才有关闭并清空。Phase 16 改为清楚的默认不发网络、明示 opt-in，撤回取消排队及清本地；不把遥测放进模拟。src/gameplay/RoguelikeRun.ts:73 的可选本地保存不是完整中盘快照。 |

## 2. 边界、跨端和确定性

- 内核 sim-core 只接受尺寸、种子、固定步、气候系数和排序后的输入命令，产生只读视图、因果事件、统计、快照。
  上边界是宿主，不反向引用音频/UI/玩法/图鉴/DOM/WebGL。实验端提供脚本、探针和导出；肉鸽端有独立的角色/战斗/关卡/经济适配层。
  内核标因果与材料伤害，玩法才结算玩家归因和奖励；绘图、Web Audio、真实时间、GPU 回读均由上层驱动。
- SoA 保留 GridWorld.ts:51–70 所列数组与原有有符号/浮点宽度（材质/标志、寿命、位移、温度/小数、相变焓、燃烧、酸、湿、带电）；
  粗流场另平面，粒子/刚体为高水位可复用槽位加 generation；床岩等固定支撑属性从物性表读取。
  渲染 metadata 和采样指标为派生层；不把前一帧的 GPU 纹理当位确定模拟状态。
- 每 tick 先固定输入序，再处理热面交换、相态、流与气、力学及结构事件；保持迁移前实际调用顺序，改变顺序只能作为独立物理工单。
  沿用既有 xorshift32 序列（Chemistry.ts:65–71），为 CA、化学、粒子及玩法分固定编号子流，不将音画 RNG 共享。
  快照保存实际子流位置、活跃块/相位、待执行命令、燃烧/结构/液体及实验的持久输入；禁止以时间或精度误差隐藏状态差异。
- 零 GC 事件接口：固定 SoA ring，kind/u16、tick/u32、seq/u32、x/y、cause、object id、参数；宿主按 (tick,seq) drain。
  可观察事件满了写溢出计数和保底汇总，不丢影响后续模拟的命令；浏览器帧速绝不作为推进时钟。第一小步先挪一条逆依赖，
  旧 API 有兼容适配，不把一切反应或成就一锅迁移。
- WASM ABI：ABI 版本 + struct of offsets/len/stride，固定容量池；WASM 拥有线性内存时 JS 用 TypedArray view 直读，内存重建才重绑。
  JS→WASM 传指针/整数，不每格调 JS 回调。不假装当前 TS GridWorld 已经零拷贝；过渡 microkernel 的复制也要进基准。
  增长后根据 Memory.buffer 或 epoch 重绑；SharedArrayBuffer/Worker 是可选开关，手机离线不要求跨源隔离才能玩。
- 快照 PHS3：小端对齐头（magic、schema 版本、尺寸、tick、输入序、物性表版本/摘要）及有界分段目录（id、offset、len），
  解析先验证版本、长度、重复/重叠、上限和完整性，再原子替换；禁止随机补全坏状态。规范序列化字节做 SHA-256；
  回放保留因果输入顺序，不保存声画设备、计时或分析日志。TS/Rust f32 运算按既有存储边界对齐，不用 fast math；
  先要求每后端自身位级及同状态恢复相等，声称跨后端同语义前必须逐字段差分（整数位等，浮点定义 ULP 与物理不变量）。
  开启光→热的可复现试验须注入记录的热能输入，不能要求不同 GPU 的图形回读逐位等价。
- TS 首先做面交换独立 oracle；Rust scalar 对照；最后 SIMD。同场四种对照（TS 旧、TS 新、WASM scalar、SIMD）报纯 kernel
  与端到端 P50/P95/P99、热活跃像素和块数、ABI/复制开销、CPU/renderer、feature/binary flag。用同一运行协议和冷热样本。
  无编译工具或无法获得 4060 机器时只能交已验证范围；不得据 Node 或 SwiftShader 宣称 60 FPS。

## 3. 品牌、许可证与隐私

| 中文 / 英文 | 调性 |
| --- | --- |
| **熔序 / Cinder Axiom**（首选） | “序”像可重复的实验规则，“熔”又像能拆开的深层铸炉，双端都说得通。 |
| 星坩残响 / Astral Crucible Echoes | 强调晶石、声景与地牢余波，游戏感更强。 |
| 赫壳深境 / Emberhusk Depths | 强调坍塌、相变与深度，听上去更偏战斗。 |

名称为原创提案，未做商标/商店可用性核定，先不改仓库名、应用 ID、存档键或线上站点。选定后逐层清理 README/UI/包名/部署名；
已发 APK 的应用 ID、签名、WebView origin 不自动变更，否则涉及更新兼容和本地设置迁移。README 的发版历史保留可追溯性。
LICENSE：建第三方清单（锁文件、实际捆绑发布物、贡献归属），建议在确认授权人和兼容性后采用 MIT 或 Apache-2.0；
代码能公开阅读不等于获准再许可，不自行加版权主体、年份或发开源授权。遥测默认关闭网络，明确用途和字段，用户可撤回，
测试 OFF/未选择态零发送、撤回无滞后发送，真后端和用户数据不参与演示仓库。

## 4. 原子工单与量化门禁

每项一提交，先量准基线。通用：check:hygiene、npm test、verify:puzzles、npm run build；GameApp.ts ≤120、禁止绕过类型。
改渲染/光路必须跑四档 1px 背墙为 0，开口对照 >0；Windows ANGLE/FXC 结果独立。任何硬门不过不推进下一阶段。
全部验收记录写入 artifacts，清楚标明命令、环境、采样窗口和范围，不把计划写作结果。

| 工单 | 独立交付与门禁（均为计划） |
| --- | --- |
| 13.0a | 保存生产源基线；逐文件核对源、测试、Android 相同，校验 build；仓库归属和许可证不先猜。 |
| 13.0b 首个代码工单 | 先断 SimulationEngine→audio 的直接反向依赖，保留原声音 API 的每材质地点与计数；静态防新反向边。给剩余遗留边逐条还债，不用永久排除。 |
| 13.1 | 成就通知/热观察移到宿主，深度气候只进系数，移动时光照策略不进内核；无 DOM 的 Node 实验推进 1000 ticks。加入事件队列次序、溢出与绑定对照。 |
| 13.2 | PRNG 接口、快照、恢复、哈希；500 ticks 两次同种子一致，保存后对照续跑 500 步逐段校验，坏数据拒绝；版本控制宏观布局/玩法另设宿主快照。 |
| 13.3 | CI、COOP/COEP 可选测试（无 Worker／离线端同样能用）、Rust WASM scalar + SIMD 构建与三后端切换；顺序迁 thermal→CA→压力模板，每个分开验。 |
| 13.4 | FROZEN_VAULT 生产视窗，活块与休眠正负控，300+热稳态样本；目标 thermal P95 ≤6ms、整步 P95 <16.67ms，硬件和软件分别报告，未在实际硬件跑则留真机待验。 |
| 14.1 | 压力与质量账本：U 管/连通器双侧稳态高差 ≤1 像素，封闭控制体质量闭合在一个像素量子以内（蒸汽和生成物质量按权重记账）；开放边界分项；冻结、化学和后续逸散做对照。 |
| 14.2 | 透壁/风洞/动量：固体无穿透，文丘里缩口实测流速↑静压↓；检验归一化散度、静止归零和分块休眠。压力或 CA 推动真实刚体、粒子、角色，关闭耦合做负控；96+刚体应通过拥塞试验与可见性能预算，不靠吞物质。 |
| 14.3 | CH1–4、截面、量热复用既有公开仪器，Node 批处理读 JSON、逐实验出固定顺序 CSV/哈希，比较重复导出。社会化真实单位不冒充实验室校准。 |
| 15.1 | 11 蓝图嵌入生产拓扑，实际六生态多种子覆盖 11/11，截断可回退，机关锚到可连通动线；旧 8 关保留，主线密库机关另做可解与错误操作对照。 |
| 15.2 | 环境杀、搬抛倒灌装与踢；同种子直接/环境各一杀，先验掉落和补给，检查位移、容器守恒及不会穿墙；首层自然道具教学。 |
| 15.3 | 4–6 格有序法术与触发预算、精英抗性与第二 Boss；验证触发顺序/递归上限、只打 DPS 在护盾期不能杀、环境解能过；宿主自动续玩还原 RNG、实体/施法链。 |
| 16.1 | 角色/敌人程序化动画与像素残渣；材质/生态纹样及识别开关，不引外部文件。录相同镜头前后帧与清晰度基准。 |
| 16.2 | 每档 auto 做走停/喷气/连续慢帧，正常能力范围内移动时 Legacy 切换=0；屏幕亮度时序加全分辨遮挡对照。分提交接 AgX 类调色、泛光、色散、焦散与动态倒影；真故障回退仍有测试。 |
| 16.3 | 宿主感官导演、24 首场景实配与生产 PCM，既有版本做基准；按峰值、响度、不削波和转场时序验收，保留 104ms 音乐专用气口。先试听同一矿道短路径（走过与实际读牌）再广改，默认效果不能盖住关键提示。 |
| 16.4 | 桌面手柄/改键和手机横竖屏 E2E、减少晃动和辅助配色、隐私同意、所选品牌落地；真机工作和软件模拟分列。 |

**顺序决策：** 先让已交付行为成为 oracle，再剥离上层依赖。只把拿到端到端差分的数据移入 Rust。
实验室的可测接口与肉鸽的环境动作分别有目标，避免一套 UI 牵制物理；画质与监听工具默认不改变同种子物理。

### 审计补证：第一批不能漏的对照

- 固定步边界：src/game/GameStep.ts:75,77 在 sim.step 之后跑结构；快照须等完整固定步结束。
  src/game/SceneView.ts:271–273,324 的异步光热输入需带 tick、序号、世界代次；现有
  src/game/BenchmarkScene.ts:14–24 短哈希只能用于原基准，不能当作全状态哈希。
- 热路径再分：src/core/FieldCadence.ts:14–21 合并 dirty 及跳步，ClimateCadence.ts:13–70 有状态预扫；
  ThermalEngine.ts:319–343 分金属补算与前沿维护。统计只区分实际执行帧与跳帧，不用零耗时帧稀释分位数。
- 正式普通地牢入口：src/game/GameSession.ts:44 → src/gameplay/DungeonLab.ts:124–159 → MacroTower；
  第 4 层另有 Boss。GrammarTower.ts:125–128 和 LandmarkFirstGen.ts:109–139 已有拓扑机关，不是所有装置都随机。
  src/gameplay/Wands.ts:327–364 单次仍是一组三元法术；PocketBottle.ts:6–23 最多尝试落 24 个像素，
  并非真实飞行瓶；Enemies.ts:329–359 与 DungeonLab.ts:295–305 已有环境击杀统计、金币和条件吸血。
  主线要加的是受控插槽、可观察的物理动作和可量化收益差，不重复接管已有计数。
- 音频回归：src/audio/AudioMixer.ts:116–125 高级链已有压缩后软拐点（简化链不同）；
  src/audio/SpaceDSP.ts:5–17,64–67 和 AcousticPath.ts:7–33 已有分场所 IR 和墙厚处理。
  scripts/verify-ost24.mjs:38–115 默认约 5 秒短采样、统一矿道空间且试听尾淡出，不能证明完整 A/B 或手机听感。
  新测试应测不淡出的实际空间、保留独立世界音轨，并跑过铜牌不触发/主动读才触发的正负控。
