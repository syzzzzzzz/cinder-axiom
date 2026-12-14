# Cinder Axiom 安卓合并测试版 · 2.3.1-qa.4

合并首小时品控修复和手机触控、HUD、冷推进及问题记录修复。
包含 QA.3 真机反馈修复及 P0 地形保护、持续挖掘、界面防误触。肉鸽触屏施法需拖动瞄准或长按，轻触不会误发。
挖掘杖要持续引导；普通战斗杖不挖空石质房体。
本包为离线测试版，Android 8 及以上，需要支持 WebGL 2 的系统 WebView。

- 应用 ID `com.mininoita.demo.playtest`，versionCode 20306。
  与既有同签名的独立试玩包兼容；不会覆盖正式应用 ID 下的存档。
- 屏幕边缘的 `BUG` 可拖动。点按暂停并记录问题，支持标签、备注、
  截图和可选 PHS3 快照。数据保存在本机，可从「查看已记列表」导出 ZIP。
- 签名、包内资源和浏览器模拟是可自动验证项，不等同于真实手机安装测试。

构建（在项目根目录；需 Node、Rust wasm32、Android SDK 35 与 Java）：

```sh
npm ci
MININOITA_QA_RECORDER=1 npm run build
python android/build_apk.py --playtest --qa --output cinder-axiom-2.3.1-qa.4.apk
```

未指定现有签名时，构建脚本使用本机调试签名；不保证可覆盖已安装 APK。

默认不传 `--playtest` 时仍构建旧的正式应用 ID；两种包不能互相覆盖。
