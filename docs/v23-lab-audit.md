# v2.3 实验室 · 阶段 A 只读审计

审查快照：`f513bfd`，实现前记录；只读审查不等于本版本的新验收。
上一轮完整物性及谜题适配见 `artifacts/material-realism-delivery.md`。
原先的 26 项清单不是本轮基线：实际有 34 个连续注册 ID。密度以水为 1；
离散热量、流量和压力均为游戏模型量，不能用作实物实验参数。

| ID | 符号 | 中文名 | 相态 | 相对密度 |
|---:|---|---|---|---:|
| 0 | AIR | 空气 | GAS | 0.0012 |
| 1 | STONE | 硅酸盐砌石 | SOLID | 2.65 |
| 2 | SAND | 石英砂 | POWDER | 2.65 |
| 3 | WATER | 矿物地下水 | LIQUID | 1 |
| 4 | WOOD | 木材 | SOLID | 0.65 |
| 5 | OIL | 原油 | LIQUID | 0.83 |
| 6 | LAVA | 熔岩 | LIQUID | 2.7 |
| 7 | ACID | 非氧化性酸溶液 | LIQUID | 1.2 |
| 8 | GUNPOWDER | 火药 | POWDER | 1.7 |
| 9 | METAL | 铁质金属 | SOLID | 7.85 |
| 10 | FIRE | 火焰 | FIRE | 0.0004 |
| 11 | SMOKE | 烟尘 | GAS | 0.0008 |
| 12 | STEAM | 水蒸气 | GAS | 0.0006 |
| 13 | ACID_GAS | 酸雾 | GAS | 0.0015 |
| 14 | SPARK | 电火花 | FIRE | 0.0004 |
| 15 | OBSIDIAN | 黑曜石 | SOLID | 2.4 |
| 16 | GLASS | 玻璃 | SOLID | 2.5 |
| 17 | ROCK | 石灰质碎岩 | POWDER | 2.7 |
| 18 | ICE | 冰 | SOLID | 0.917 |
| 19 | CRYSTAL | 晶石 | SOLID | 2.65 |
| 20 | CRYO_GEL | 低温凝胶 | LIQUID | 1.15 |
| 21 | THERMITE | 铝热剂 | POWDER | 4.2 |
| 22 | STICKY_TAR | 黏焦油 | LIQUID | 1.35 |
| 23 | ETHER | 乙醚 | LIQUID | 0.71 |
| 24 | MUD | 湿泥 | POWDER | 1.8 |
| 25 | PRISM_CRYSTAL | 棱镜晶石 | SOLID | 9.99 |
| 26 | ASH | 灰烬 | POWDER | 0.55 |
| 27 | CHARCOAL | 木炭 | POWDER | 0.4 |
| 28 | HYDROGEN | 氢气 | GAS | 8.4e-05 |
| 29 | CARBON_DIOXIDE | 二氧化碳 | GAS | 0.00184 |
| 30 | COLD_NITROGEN | 冷氮气 | GAS | 0.0021 |
| 31 | MOLTEN_GLASS | 熔融玻璃 | LIQUID | 2.3 |
| 32 | CERAMIC | 陶砖 | SOLID | 2.15 |
| 33 | MOLTEN_METAL | 熔融铁 | LIQUID | 7.0 |

## 已修复的漏洞与仍缺失的量

- `physics/MaterialProperties.ts` 是稳定 ID 与物性源；`core/materials.ts` 在启动时编译分相、密度、导热、电导与滞回阈值。
  AIR 是空位，SPARK 是独立更新的短寿命事件；运行期相态字节存在哨兵，不等同于科学分类。
- `core/DensityMotion.ts` 的通用规则允许液体/散粒穿过轻液、气体与火焰。交换保留温度小数、潜热、湿度等像素状态；
  冰有承重支撑时是固体，不等于把所有冰体逐像素下落。测试见 material-realism-matrix。
- `core/ThermalEngine.ts` 复用冷热双向传导、潜热和热平衡死区；相变更改经网格脏区与承重监听进入 12A/12B。
  `physics/StructuralIntegrity.ts` 评估失撑，`RigidBody2D.ts` 处理脱附运动与回栅。
  高温壳的自发光随温度退去，不改冷墙遮光。参见 thermal-climate-sleep、material-incandescence、structure-workshop-drop。
- `physics/ReactionRegistry.ts` 与 `core/Chemistry.ts` 已实现注册、候选匹配与效果执行；
  不能把旧版“缺失反应”原样记为未做。已涵盖沸溢、闷烧与可燃气场、酸蚀与稀释、玻璃/陶砖成形、
  遇水淬壳、含水失活/干燥、冷媒与挥发物；相态过程、腔室压力、气体输运另由专用求解器驱动，不另造反应矩阵。
  特别区分石灰质碎岩与普通硅酸盐砌石，不向所有岩石凭空赋予相同气体产物。
- **A 的行为缺口：** 折射率、自发光、遮光字节均已有；光不透过不等于光被转化成热。
  `render/OpticalHeatBridge.ts` 在低分辨率下对准直光束通量异步读回；
  `render/OpticalDose.ts` 用 ICE 特例和不透明度门限决定受热，无逐材质吸光生热系数。
  现有桥不采一般全场 RC 稳态辐照度；按材料定点读取一般 RC 入射照度是后续扩展，不可冒称当前已覆盖。
- 模型边界：有限压缩能量/调度、格点时标、热/风系数均未校准；低温凝胶不是液氮的精确物态方程。
  物理朝向、相序、碰撞与守恒需用生产入口复验，不用历史测试数替代。

## 已有风场不是假风，也还不是完整实验风洞

| 路径 | 基线能力 | 缺口/下一步 |
|---|---|---|
| AirflowGrid / AirflowField | 4px 交错面速度、固体掩码、随视窗移动的有限活动区；低速/低脉冲吸附到零，活动区才唤醒 | 静压与脉冲查询目前混合；缺独立涡量探针与装置开关后的稳态测试 |
| AirflowSolve | 双线性半拉格朗日回溯、逐固壁限回溯；面法向截断，散度→12 次 Jacobi→压力梯度投影；curl 约束 | 不保证任意网格精确零散度；缺缩口速度/静压与尾流对照的定量验证 |
| PressureStencil / StencilKernel | 按固壁掩模算开放面系数，可按 4 色异步准备，版本过期丢弃，关闭或不可用时同步等价 | 不是在 Worker 做整套压力迭代；需保住同步/异步一致性 |
| GasAdvection / AtmosphereField / RigidBody2D | 气体与风速度、氧气/可燃气输运、刚体运动已有耦合 | 不能代表颗粒/滴按相对风受力、面压力积分力矩或热风输运已验收 |
| UI / 预设 | 现有实验控制、调试风场与传感器可复用 | 缺普通模式鼓吸风装置、烟排与切换式风洞，以及针对这些装置的可复验数据 |

阶段 A 只补光热物性与接线；不添加阶段 C 材质，不更换风场或渲染算法，不改谜题参数。
无独立硬件/驱动复验，不从软件 WebGL2 或固定 ticks 数推断 Windows 真机帧率。
