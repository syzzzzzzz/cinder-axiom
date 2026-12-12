# 14.5 · 无头实验台

仓库根目录安装依赖后编译当前源码，按同一份清单在两个独立进程运行。输出目录必须尚不存在。

```sh
npx tsc -p tsconfig.test.json && node tests/setup.cjs
node scripts/run-lab-batch.cjs scripts/lab-u-tube.json run-a
node scripts/run-lab-batch.cjs scripts/lab-u-tube.json run-b
cmp run-a/series.csv run-b/series.csv
cmp run-a/series.csv.sha256 run-b/series.csv.sha256
(cd run-a && sha256sum -c series.csv.sha256)
```

清单 v1 的 experiments 按数组顺序各建一个世界。示例中两个管臂各宽 12 px，初始高差 20 px；
接通底部后从左向右净过流 120 个液体像素，密封对照过流 0。两条截面反向，读数符号相反。

- id 为不重复的 ASCII 字母开头标识，seed 为非零 uint32，width/height 各从 16 至 1600/960，
  ticks 为 1–100000，hydrostatic 显式 true 启用液压。最多 64 个实验。
- commands 使用内核队列，tick 从 0 起，在该步前按清单顺序刷入以 x,y 为左上角的 width×height 区域。
  material 使用现有物质符号。单个区域最多 4096 px，最多 4096 条命令。
- points 最多 4 个 [x,y]，sections、regions 各最多 2 个 [x,y,x1,y1]。坐标为整数世界像素，Y 向下。
  至少一个仪器。截面法向为 (dy,-dx)/长度，线段半开；量热框含两端，超过 16384 px 每 6 步采一次。
- 输出 UTF-8 LF，先实验、再模拟步（从 1 起）、再 CH1–4 / L1–2 / R1–2。
  按 ProbeRing 固定的点、线、框字段顺序取并集，剔除墙钟时间。不可用值留空，特别是无头光照；
  不填假零、不复制过期样本。实时测量使用前端同一组有界 600 行 TypedArray 环，逐样本写盘。
  仅成功退出且有对应摘要文件时视为完整结果，失败后用新目录重跑。
- **非 SI 仪器**：60 tick/s；速度 px/tick；liquidPressure 是水柱像素当量，
  staticPressure 是风场投影静压，pulsePressure 是瞬态压差。eulerVolumePerSec 为风场估计，
  各相 PxPerSec 是实际交换与粒子过线，MassPerSec 为密度加权，不等于封闭质量账本。
  sensibleHeat = Σ Cᵢ(Tᵢ−20)，heatCapacity = Σ Cᵢ，均仅计网格，不含游离刚体、潜热或化学能。

## 六场仪器与对照

用上面的命令换成 `scripts/lab-six-fields.json` 并指定两个新目录。清单包含三个同种子正负控：
线圈与无源对照、跨阈值盐水电解与低电势对照、闭合原电池与断线对照。共 1520 行；
断路例应有开路电压但截面电流和细丝热功率为零。每次只比较相同代码版本、清单和求解后端。
摘要覆盖表头和全部数据行，包括最后的 LF；不只校验终态。

- `electromagnetic: true` 开启电磁耦合；`faradaic: true` 另启界面电荷账本。
  `voltage: [x,y,value]` 仅覆盖指定端口电势，不能凭空创建端口。后两项均需电磁耦合。
- 点读数：`voltage` 电势；`currentDensity` 为传导与涡流两者相加后，对相对面取均值所得向量的模。
  `magneticX/Y/Z`（分别为 magneticX、magneticY、magneticZ）及 `magneticMagnitude` 为磁场分量与模；
  `electricHeat`、`eddyHeat` 是每模拟秒的各分支热源功率，非最终沉积温升，合并后仍有稳定性限幅。
  `charge` 为相邻界面尚未结算的电荷绝对值之和，`alkalinity` 是局部碱余量计数，不是 pH。
- 截面 `totalCurrent`：以端点像素右下角为对偶网格顶点，沿离散折线累加传导与涡流的带符号面电流。
  向下为右法向，向右为上法向，反向读数反号。与粒子过线的像素中心取样位置相差半格。
- 框读数 `magneticFlux` 为含边界像素的 Bz 总和，正向沿 +Z；
  `fluxRate` 用连续两次有效采样的双精度磁通差除以实际模拟秒差。首帧、断测时留空。
- 在科学仪器中选择「七轨同屏」同时观察四个点的温度、静压、风速、电势、电流密度、磁场模和
  两个框的磁通。每轨独立缩放，横轴统一为最近 600 步；具体数值见相应仪器的「全部测量字段」。
  电磁与电化学均为内部求解器单位，未启用的场不填假零。
