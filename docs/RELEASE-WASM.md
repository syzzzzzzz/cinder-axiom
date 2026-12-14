# 发布构建的真实 WASM 验证

发布包必须由实际的 Rust crate 生成三个独立的 WASM 文件，不能用 TS 回落结果验收。

```bash
rustup target add wasm32-unknown-unknown
npm ci
npm run build:release
find dist/wasm -type f | sort
CHROMIUM_PATH=/path/to/chromium node scripts/verify-release-wasm.mjs dist
```

构建链是 `cargo build --offline --locked --release --target wasm32-unknown-unknown`；
两 crate 均为无外部依赖的 `cdylib`，不使用 `wasm-pack`。严格模式缺编译器、目标库或有效二进制即终止，
不会打出 TS-only 发布包。`npm run build` 仍为无 Rust 的开发者保留可见的 TS-only 构建，不符合发布门禁。

Vite 将编译得到的字节直接生成 `dist/wasm/{field-solver,thermal-scalar,thermal-simd}.wasm`。
正常页面通过同源请求读取这些文件，在游戏构造前配置场求解器。热场初始用兼容 scalar，随后可在下一次挂载新场景时采用实测更合适的原生变体。
浏览器运行故障时的 TS 回落仅用于保住页面，验真器会检查真实文件、真实 HTTP 响应及运行期非零原生调用，严格拒绝把回落判为成功。
校验分别在生产稳态热压测与电磁感应实验内驱动生产模拟；它不手动选择后端、不注入 WASM 或使用测试工厂。

验 APK：解包至临时目录后，将 `assets/public` 作为脚本的目录参数。此步骤是在 Chromium 上运行成品 Web 资源：
它不等同于 Android 真机 WebView 运行验证、GPU 认证或签名检查。
