# 自托管部署

EasyBox 的免费额度、任务队列和清理巡检按单实例设计。本文提供最小自托管步骤，不构成备案、许可、隐私或支付合规意见；面向公众部署时，请根据所在地区要求完成必要手续并如实披露运营者和联系方式。

## 环境变量

从根目录 `.env.example` 复制 `.env`，至少设置：

- 强管理员密码 `ADMIN_PASSWORD`；
- 随机会话密钥 `AUTH_SECRET`；
- `MYSQL_*` 数据库连接；
- 正式域名 `NEXT_PUBLIC_SITE_URL`；
- 公开运营者、联系邮箱和源码地址；
- 正式邮件渠道 `EMAIL_PROVIDER=smtp` 及 `EMAIL_SMTP_*`。

生产环境不会接受空管理员密码、`admin123`、过短密码或示例会话密钥。

## 本地构建运行

```bash
npm ci
npm run download:models
npm run build
npm start
```

运行环境需要 Node.js 22、MySQL 8。Office 转 PDF 需要 LibreOffice，PDF 压缩和转图片需要 Ghostscript；缺少可选依赖时只有相关工具不可用。

## Docker

```bash
docker build -t easy-box:local .
docker run -d --name easy-box \
  -p 127.0.0.1:3000:3000 \
  -v /data/easy-box/.data:/app/.data \
  --env-file .env \
  easy-box:local
```

镜像会编译 whisper.cpp 并下载 U²-Net、Tesseract 和 Whisper 模型。请为模型、LibreOffice、任务临时文件、数据库和日志预留足够磁盘空间。

如果使用 `deploy/compose.yaml`，请先按 `deploy/env.example` 创建 `deploy/.env`，设置 `DOMAIN` 和所有密码，并把 `APP_IMAGE` 指向你构建的镜像，例如 `easy-box:local`。仓库中的 GHCR 镜像地址不保证长期可拉取，也不代表个人部署的维护承诺。

## 反向代理

只让 Caddy、Nginx 或其他反向代理向公网开放，应用端口绑定本机回环。代理需要：

- 启用 HTTPS；
- 保留客户端真实 IP，并覆盖客户端自行伪造的转发头；
- 根据文件上限设置请求体大小；
- 设置合理的上传、代理读取和空闲超时；
- 不把上传文件、下载地址、邮箱验证码或 Authorization 请求头写入访问日志。

EasyBox 默认读取 `X-Forwarded-For` 的末段作为客户端 IP，反向代理必须正确追加该值，否则免费额度可能不准确。

## 文件与备份

- 任务文件位于 `.data/uploads` 和 `.data/outputs`，不要将这些目录纳入公开静态资源或提交到 Git。
- 任务文件默认在结束后自动清理；备份系统如包含 `.data`，应缩短备份保留期或排除文件目录。
- MySQL 保存账号、任务元数据、反馈和历史记录。备份应加密并限制访问。
- 不要把数据库转储、真实 `.env` 或服务器日志放进源码仓库或公开 Issue。

## 升级

升级前备份数据库，并查看 `CHANGELOG.md`。拉取新版本或镜像后重新执行健康检查：

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

AGPL 第 13 条要求：如果你修改程序并通过网络向用户提供服务，应向这些用户显著提供对应源码的获取方式。本站页脚包含源码入口，部署者修改后应更新 `NEXT_PUBLIC_SOURCE_URL` 指向实际运行的对应源码。
