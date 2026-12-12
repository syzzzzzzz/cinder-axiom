# Oracle Linux / Ubuntu · ARM64 与 x86_64
本包不会自行部署、连接甲骨文或对外上报。纯静态托管只放 dist/，不添加能力标头，客户端仅保留本地统计。
以下命令供管理员在选定的服务器上操作。需要 Node 22+、systemd、HTTPS 域名、Caddy 或 nginx（二选一）。

1. 在开发机运行 `npm ci && npm run build`。在服务器项目目录执行：
   ```sh
   sudo install -d /srv/mininoita
   sudo cp -r dist server /srv/mininoita/
   sudo install -m 644 deploy/mininoita.service /etc/systemd/system/mininoita.service
   command -v node   # 若不是 /usr/bin/node，修改 ExecStart
   sudo install -m 600 /dev/null /etc/mininoita.env
   openssl rand -hex 32
   sudoedit /etc/mininoita.env
   ```
   写入两行：`STATS_TOKEN=替换为刚生成的随机值` 和 `PUBLIC_ORIGIN=https://game.example.com`。
   替换实际域名，不加末尾斜线。令牌仅存服务端，不得放进前端、URL 或仓库。
2. `sudo systemctl daemon-reload && sudo systemctl enable --now mininoita`。
   `curl -I http://127.0.0.1:8787/api/telemetry` 应返回 204 和能力标头。端口 8787 只监听回环地址。
3. 选用一个反代模板，并把其中的 game.example.com 替换成真实域名：
   - Caddy：将 Caddyfile 安装至 /etc/caddy/Caddyfile，检查 `caddy validate --config /etc/caddy/Caddyfile` 后 reload。
   - nginx：申请 TLS 证书，把 nginx.conf 装入 http 块引入的 conf.d；检查 `nginx -t` 后 reload。
   - 实例和云安全组仅向公网开放 Web 端口 80/443；不要开放 Node 端口。慎用转发日志，勿保存请求体或访客 IP。
4. HTTPS 首页 HEAD 应有 X-MiniNoita-Telemetry: 1；未授权访问 /api/stats 应为 401。
   打开 /api/dashboard，用户名 stats、密码为 STATS_TOKEN。也支持通过 Authorization: Bearer 读取聚合 JSON。
   不要把公开静态根目录设为项目根目录。确认数据与环境配置无法从 Web 读取。
5. 服务只向 /var/lib/mininoita/data/telemetry.jsonl 追加白名单字段；不写 IP、UA、完整显卡名或任意文本。
   每条至多 4 KiB，后端按连接地址每分钟最多 120 个请求；反代共用回环预算，适合小型试玩。
   公开服务并不等于真人身份认证，统计可能存在偏差。定期轮换/清理 JSONL，并监控磁盘空间。
   清理或导出时可短暂停服；删除日志即删除该批样本。备份也应限制读取、设定保留期。
6. 看板配对同匿名会话的死亡与不同新局，最多 30 秒；只计已观察满窗口或已匹配的死亡。
   有效局时取客户端剔除暂停后的已结束/放弃/死亡局，不把沉默会话当作零时长。
   跑分为客户端自报，按软硬件与显卡家族分组；无 GPU 查询结果时展示暂无，CPU 与 GPU 单列。
