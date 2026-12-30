# 熔序 2.3.2-rc.7：24 小时游玩后的品控修复

基线为 `07d11015`。此轮不扩建物理系统、不更换外部视觉或音频资产。

## 修复与验收入口

| 缺陷 | 实现及验证 |
| --- | --- |
| D3 触控没有装配关键机关 | 同一只读目标用于按钮和真实执行，阶段、可达性及对象身份重新校验；修复冷线路仍带电时的维修路径。 |
| 铁屑逐渐堵死出膛 | `FaradayShavings` 内部维护喷口、真实碰撞、待沉积载荷和回流；落下的铁保存为脱离物料，已建石墙及堵塞不会被删除。 |
| 移动端盲拾取及长结算 | 显示物品及替换槽、收取时校验实际对象；可行领取才显示；标题、死因和重开常驻首屏，详情在内层滚动。 |
| 升华与持有武器不符、初期远端误杀 | 根据实际施法分支决定适配；保留教学油泥和真实环境击杀回报，防止不相容自燃词缀和待命误烧；未选卡可续玩。 |
| 空中反序组合键 | 空中歧义踢击判定窗口为 100ms；地面踢击及时结算。 |
| 画质治理与假绿 | 真正前台持续长帧纳入自动调度，后台/菜单隔离；双腿有效光照计时至少各 10 个样本才能认证硬件，CI 不吞掉子进程失败退出码。 |

```sh
npm ci
npm run check:hygiene
node scripts/check-kernel-boundary.cjs
npx --no-install tsc --noEmit
npm test
npm run verify:puzzles
npm run build:release
node scripts/verify-release-wasm.mjs dist
node scripts/verify-faraday-touch.mjs
node scripts/verify-soak-player-ux.mjs
node scripts/verify-input-chords.mjs
node scripts/verify-rogue-flow.mjs
node scripts/verify-clue-endings.mjs
node scripts/verify-world-lettering.mjs
node scripts/verify-ci-lettering-exit.mjs
node scripts/verify-rc-wall-webgl.mjs --cloud
```

Boss 门禁使用生产关卡，真实触点与战斗，定位和时钟控制作为测试夹具；不是真人自然通关记录。
软件环境中的成对测量用于排查自动降载失效，不是移动端流畅度认证。使用实际 Android 设备复核帧耗时及交互。

Android 私有 QA 与正式发行仍相互隔离，必须用原先持久化签名更新，详见 [打包说明](../ANDROID-PLAYTEST.md)。
没有旧私钥时，无权冒充旧签名；只能由持有签名的人完成构建，或明确选择新的安装身份。
