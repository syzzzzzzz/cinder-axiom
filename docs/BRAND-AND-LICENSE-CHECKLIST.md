# 熔序 / Cinder Axiom · 发行前核对

| 项目 | 值 |
| --- | --- |
| 中文与英文标题 | 熔序 / Cinder Axiom |
| 仓库与 npm 包名 | cinder-axiom |
| 正式 Android 应用 ID | com.cinderaxiom.game |
| QA Android 应用 ID | com.cinderaxiom.game.qa |
| 文件名前缀 | cinder-axiom-<version> |

## 每次打包

- 对照 `package.json`、锁文件和 `dist/cinder-build.json` 的名称、版本与构建类型。
- 核对标题页、图标、网页与 APK。正式包不含 QA 导出桥。两个 Android 应用独立存档。
- 保留存档、键位和既有调试接口使用的兼容标识。修改前需有读旧数据的迁移测试。
- 检查源码归档包含根目录 [LICENSE](../LICENSE) 和 [NOTICE](../NOTICE)。原创部分保留现有权利，未新增开源授权。
- 依赖更改时按锁文件更新第三方清单，核对实际分发内容、版权标识及须随包提供的原始许可与通知。
- 核对新增字体、图像、音频与商店宣传材料的来源和使用范围。移除私钥、私人存档和验收临时文件。
- 上架前另行确认商标、署名、隐私说明与分发授权。本清单不代表已获上架许可。
