# 名称、许可证与 Android 迁移待拍板清单

这份清单不是发布授权。当前仓库仍是 syzzzzzzz/cinder-axiom，页面与
Android 安装名称仍为 MiniNoita。npm 包仍是私有 mininoita@2.3.1，
本工单不改仓库名、包名、版本号、Android applicationId、签名或 LICENSE。

## 当前依赖清点

基于本仓库 package-lock.json 的 66 条第三方包记录（包含非当前平台的
可选构建二进制），没有缺失 SPDX 字段：MIT 62、Apache-2.0 2、
ISC 1、BSD-3-Clause 1。按已锁定版本核对对应发布物，不把仓库的
许可证与工具或依赖的许可证混用。

| 范围 | 已锁定内容 | 许可 / 处理 |
| --- | --- | --- |
| 直接 Web 构建 | Vite 7.3.8、TypeScript 5.9.3 | MIT、Apache-2.0；如随源码包分发工具，保留对应文本与告知 |
| 浏览器验收 | playwright-core 1.57.0 | Apache-2.0；测试用浏览器及驱动由环境供应，不包含进游戏包 |
| 主要传递构建 | esbuild 0.28.2、Rollup 4.70.2、PostCSS 8.5.34、nanoid 3.3.20、fdir 6.5.0、picomatch 4.0.7 | MIT；以锁文件为准，最终二进制包确认实际包含项 |
| 其它传递 | picocolors 1.1.1、source-map-js 1.3.0 | ISC、BSD-3-Clause；重分发时随附对应告知 |
| Rust/WASM | 本仓库 thermal_flux 与 field_solver | 两个 crate 无独立 crates.io 依赖；工具链本身不打进游戏包 |
| Android | 系统 Activity、WebView；编译/签名用本机 SDK | 不内置第三方 Android 库；系统 WebView 不是源码生成的资产 |
| 音画 | 代码生成的 WebGL/Canvas 美术、OST、SFX，默认分轨清单未启用 | 无随包外部图片、字体及录音分轨；今后引入音源单独记录权利、署名和再分发范围 |
| 科学与媒体验证 | 本地 Python、Chromium、可选 FFmpeg | 测试/分析工具不自动纳入最终发布；如某套工具随包再核其条款 |

发布候选先核对 dist、APK 与源码包清单，把**实际附带**的第三方许可
文本和 NOTICE 放进发布物，再由维护者选择原创代码许可；不要用一份
项目 LICENSE 替代依赖各自的许可。当前未新增项目 LICENSE。公开可读
不等于已授予复制、修改或二次分发权。本项目参考的游戏名仅用于描述灵感，
最终图标、商标、音源和宣传文案另核实。

## 更名决策分三层

1. **显示名**：若拍板「熔序 / Cinder Axiom」，先改产品文案、关于页、
   README 和 Android label；这层不要求迁移安装或存档。
2. **仓库与 npm**：仓库迁移前确认链接、Pages、CI、贡献指南及现有用户
   的 clone 地址；npm 私有包名保持不变，除非明确计划发布或改名。
3. **Android 安装身份**：当前 manifest package 为 com.mininoita.demo，
   versionCode 20301、versionName 2.3.1，最低 Android 8。保持原 package
   与签名证书且提高 versionCode 才走同包更新。更换 applicationId 会被
   Android 视作另一应用；不会覆盖旧安装，也不会自动继承它的应用数据。
   签名变更同样要做更新兼容决策，不在本轮更换。

## 离线 origin 与续玩数据

原生 wrapper 将离线资源放在 https://localhost/index.html，并使用同一
安全 origin 储存 IndexedDB PHS3、缓存、设置和图鉴。仅改 Android label
不会更换 origin。更换协议、主机或端口会换存储分区；不要期待跨 origin
直接读取 IndexedDB，也不要为迁移放开 file:// 或注入通用 JS 桥。

若决定迁移，先发可回退的旧包更新，提供由用户主动触发的 PHS3/设置导出；
新包导入时校验签名或完整性及版本，保留旧包直到续玩、图鉴、键位、静音
与遥测同意状态都验证。遥测在新安装/无可信明确同意时保持默认关闭。
没有任何包名、URL、认证或 Android 数据迁移在此次自动实施。

## 发布前仍需本人确认

- 最终公开名称（及与旧名的并列过渡）。
- 原创代码 LICENSE 与附带依赖告知清单。
- 签名证书和 applicationId 是否保持，对旧用户是否必须原地升级。
- Windows Chrome/Edge 默认 D3D11 的 2080 Ti / 4060 回归、GPU 查询与真实帧时间。
- 物理 Android 装机、三指操控、保持按键时切后台再返回、音频恢复、
  原生离线 origin 同包升级保数据。Chromium 触屏仿真不等同真机。
