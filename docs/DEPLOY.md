# 部署指南

## 前置说明

- 国内服务器必须完成 **域名备案** 才能用 80/443 提供服务；不想备案可用香港/海外服务器，但内地访问速度略差。
- 网站在线购买默认关闭（`src/lib/pricing.ts` 的 `ONLINE_PURCHASE_ENABLED=false`）：对外仅呈现「卡密兑换」，收银台页 `/pay/[orderNo]` 与模拟支付回调均不可达，利于个人备案审核；个体户/公司主体接好真实支付渠道后再改为 true 开启。
- 需要一个 MySQL 5.7+ / 8.0 实例（宝塔可直接装，或用 Docker 起一个 `mysql:8`）；首次启动自动建表。
- 部署后第一件事：**修改 ADMIN_USERNAME / ADMIN_PASSWORD 与 AUTH_SECRET**（管理员账号首次启动自动内置，改 .env 重启即同步；数据库连接走 `MYSQL_*` 环境变量）。

## 方式一：Docker（推荐）

```bash
docker build -t easy-box .

docker run -d --name easy-box \
  -p 3000:3000 \
  -v /data/easy-box/.data:/app/.data \
  -e ADMIN_USERNAME=admin \
  -e ADMIN_PASSWORD=换成强密码 \
  -e AUTH_SECRET=换成随机长字符串 \
  -e MYSQL_HOST=172.17.0.1 \
  -e MYSQL_USER=easybox \
  -e MYSQL_PASSWORD=换成强密码 \
  -e MYSQL_DATABASE=easy_box \
  -e JOB_CONCURRENCY=2 \
  -e HEAVY_JOB_CONCURRENCY=1 \
  -e SIGNUP_BONUS_POINTS=5 \
  -e PAY_PROVIDER=mock \
  --restart unless-stopped \
  easy-box
```

镜像内已包含 ffmpeg（ffmpeg-static）、中文字体（水印依赖）、LibreOffice（Office 转 PDF）、whisper.cpp（视频转字幕）。构建时会下载 AI 模型（u2net + OCR 语言包 + whisper ggml-small，合计约 650MB）；构建机无外网时可删掉 Dockerfile 里的 `download-models` 那一行，改为运行时挂载 `models/` 卷。磁盘请预留：LibreOffice 约 +500MB，模型约 +650MB。

## 方式二：宝塔 / PM2 直跑

```bash
npm install
npm run build
pm2 start npm --name easy-box -- start
```

- Node ≥ 20（推荐 22）。
- Linux 需安装 ffmpeg：`apt install ffmpeg`（或继续用内置 ffmpeg-static，无需安装）。
- 水印是中文时需要系统有中文字体：`apt install fonts-noto-cjk`。
- Office 转 PDF 需安装 LibreOffice：`apt install libreoffice`（可用 `SOFFICE_PATH` 指定路径）。
- 视频转字幕需编译 whisper.cpp（v1.7.6，产物 `whisper-cli`）并用 `WHISPER_PATH` 指向它；运行时还要 `libgomp1`。AI 模型：`npm run download:models`。

## 反向代理 + HTTPS

- 宝塔：新建站点 → 反向代理到 `127.0.0.1:3000` → 申请 SSL 证书。
- Nginx 手动配置时注意 `client_max_body_size 600m;`（视频上传 300MB 上限，600m 留出 multipart 开销余量）。
- 限流与防刷依赖真实客户端 IP：保持 nginx 默认的 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`（真实 IP 会追加在 XFF 末段），不要手动覆盖为客户端可伪造的值。

## 性能与容量

| 项目 | 默认 | 调整 |
|---|---|---|
| 并发任务数 | `JOB_CONCURRENCY=2` | 2核2G 用 2；4核4G 可到 4 |
| 重型任务并发 | `HEAVY_JOB_CONCURRENCY=1` | 视频/Office/Whisper/Ghostscript/AI/OCR 单独限流，2核2G 建议保持 1 |
| 单文件上限 | 300MB（视频）/ 100MB（PDF）/ 20MB（图片） | `src/lib/pricing.ts` 里 `maxSizeMB` |
| 批量文件数 | 20~200 个/次 | 同上 `maxFiles` |
| 单次总大小 | 批量工具 150~300MB（防大批次打满内存） | 同上 `maxTotalMB` |
| 结果保留 | 24 小时自动清理 | `src/lib/cleanup.ts` 的 RETAIN_MS |

注意：浏览器上传已改为 4MB 分片逐片落盘，合并时使用固定 1MB 缓冲，不再需要为整段视频预留 1 倍内存；旧式整包/脚本直传仍经 `formData()` 缓冲。未完成分片默认 24 小时过期，由清理任务删除。

## 备份

需要备份的东西：

1. **MySQL 数据库** —— 用户、点数、卡密、订单全部在库里（**丢了=丢了所有用户资产与库存卡密**）。
   mysqldump 示例：`0 4 * * * mysqldump -u easybox -p'密码' easy_box | gzip > /backup/easybox-$(date +\%F).sql.gz`
2. `.data/outputs/` —— 未过期的处理结果（可选，会自动过期）。
3. `.data/uploads/`、`.data/chunks/` —— 任务输入与未完成分片（可选，会自动清理）。

## 常见问题

- **监控探活**：`GET /api/health` 返回 `{"ok":true}`（会顺带检查数据库连通性，数据库异常时返回 503），可配置到宝塔监控 / UptimeRobot 等工具。
- **水印中文变方块**：系统缺中文字体，装 `fonts-noto-cjk`。
- **大视频提交后无响应**：检查反代 `client_max_body_size` 和内存。
- **启动报数据库连接失败**：检查 `MYSQL_*` 环境变量与数据库白名单；首次启动会自动建表，无需手动导入。
- **点数没扣/没退**：所有变动都记在 `point_ledger` 表里，可按用户查流水排查。
- **接入真实支付**：实现 `src/lib/payment.ts` 的 `PayProvider`，回调验签后调用 `markOrderPaid()`（幂等），再设 `PAY_PROVIDER` 切换；mock 收银台仅用于演示。
