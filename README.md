# 轻工具箱 (easy-box)

用户账号制 + 点数计费的在线工具箱：注册送免费点数 → 在线购买（模拟支付，可接真实渠道）或闲鱼卡密充值 → 按次使用工具。

## 一期已内置工具（9 个）

| 工具 | 扣点 | 后端 |
|---|---|---|
| 视频压缩 | 2 | ffmpeg (H.264/AAC) |
| 视频提取音频 | 1 | ffmpeg |
| 音频剪辑 | 1 | ffmpeg |
| PDF 合并 | 1 | pdf-lib |
| PDF 拆分/提取页 | 1 | pdf-lib |
| 图片转 PDF | 1 | pdf-lib + sharp |
| 图片批量压缩 | 2 | sharp |
| 图片批量加水印 | 2 | sharp (SVG 水印) |
| 图片批量改名 | 1 | JSZip |

二期三期已预留目录项（PDF 转 Word、监控订阅、电子请柬、证件照、视频转字幕），后台可随时启用，见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 技术栈

| 类别 | 选型 |
|---|---|
| 框架 | Next.js 15（App Router）+ React 19 + TypeScript 5 |
| 样式 | Tailwind CSS 4 |
| 视频音频处理 | ffmpeg-static（npm 内置 ffmpeg，无需单独安装） |
| PDF 处理 | pdf-lib |
| 图片处理 | sharp |
| 打包下载 | JSZip |
| 数据存储 | MySQL（mysql2，启动自动建表，无需迁移工具） |
| 用户体系 | 用户名 + 密码（scrypt 加盐），HMAC 签名会话 Cookie |
| 支付 | 内置模拟收银台（`PAY_PROVIDER=mock`），支付渠道抽象层可扩展支付宝/微信/易支付 |
| 任务队列 | 进程内并发队列（`JOB_CONCURRENCY` 可调） |
| 运行环境 | Node.js ≥ 20（推荐 22）；Docker 镜像基于 `node:22-slim` |

## 本地开发

```bash
npm install
cp .env.example .env   # 修改 ADMIN_PASSWORD、AUTH_SECRET 与 MySQL 连接
npm run build && npm start   # http://localhost:3000
```

需要一个可用的 MySQL 5.7+/8.0 实例；首次启动自动建表（users / cards / jobs / orders / point_ledger / settings）。

后台：`/admin`，用管理员账号密码登录。账号首次启动自动内置：用户名来自 `ADMIN_USERNAME`（默认 `admin`），密码来自 `ADMIN_PASSWORD`（默认 `admin123`，**部署必须修改**；改完 .env 重启即同步到账号，忘记密码也用它找回）。管理员账号在 users 表中 `role='admin'`，走与普通用户一致的登录会话。
充值页：`/recharge`（套餐购买 + 卡密兑换 + 订单记录）

冒烟测试：先启动服务（默认 `http://127.0.0.1:3111`），再 `node scripts/smoke.mjs`，自动走完「后台登录 → 生成卡密 → 注册用户 → 兑换卡密 → 提交任务 → 模拟支付充值 → 下载」全流程。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `ADMIN_USERNAME` | `admin` | 管理员用户名（首次启动自动内置账号） |
| `ADMIN_PASSWORD` | `admin123` | 管理员密码，**部署必须修改**；改后重启即同步，忘记密码用它找回 |
| `MYSQL_HOST` / `MYSQL_PORT` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | `127.0.0.1` / `3306` / `root` / 空 / `easy_box` | MySQL 连接配置 |
| `AUTH_SECRET` | 从 ADMIN_PASSWORD 派生 | 用户会话 Cookie 签名密钥，**部署必须修改** |
| `SIGNUP_BONUS_POINTS` | `5` | 新用户注册赠送点数（首次启动写入数据库，之后在后台「站点设置」调整） |
| `PAY_PROVIDER` | `mock` | 支付渠道：`mock` = 站内模拟收银台 |
| `JOB_CONCURRENCY` | `2` | 同时处理的任务数（2核2G 用 2，4核4G 可到 4） |
| `NEXT_PUBLIC_SITE_NAME` | `轻工具箱` | 站点显示名称 |
| `FFMPEG_PATH` | 内置 ffmpeg-static | 可选手动指定 ffmpeg 路径 |

## 项目结构

```
src/
  app/
    admin/          后台管理（生成卡密 / 用户 / 订单 / 站点设置）
    recharge/       充值页（套餐购买 / 卡密兑换 / 订单记录）
    pay/[orderNo]/  模拟收银台（PAY_PROVIDER=mock 时使用）
    api/
      auth/         注册、登录、登出、会话、卡密兑换
      pay/          下单、订单状态、模拟支付回调
      jobs/         任务提交与状态轮询
      files/        处理结果下载
      admin/        后台接口（登录 / 卡密 / 任务 / 用户 / 订单 / 设置 / 统计）
    tools/[tool]/   工具页（由 pricing.ts 目录自动生成）
  components/       前端组件（用户状态 / 工具列表 / 运行器 / 充值 / 收银台 / 后台客户端）
  lib/
    pricing.ts      工具目录：扣点、参数、限额、点数套餐都在这定义
    processors/     处理函数：ffmpeg / pdf / images 实现
    queue.ts        进程内并发任务队列
    db.ts           MySQL 连接池 + 自动建表 + 事务助手
    store.ts        数据访问层（用户 / 卡密 / 任务 / 订单 / 点数流水 / 设置）
    payment.ts      支付渠道抽象 + mock 实现
    cleanup.ts      结果 24 小时自动清理
    auth.ts         用户会话 / 密码哈希 / 管理员鉴权
  instrumentation.ts  启动时初始化数据库、恢复中断任务、启动清理
scripts/smoke.mjs   全流程冒烟测试
docs/               部署指南 / 路线图 / 闲鱼运营文案
```

## 核心机制

- **用户账号**：注册即送免费点数（`SIGNUP_BONUS_POINTS`，默认 5，可在后台调整），按次扣点，失败自动退点。
- **充值两条路**：网站在线购买（下单 → 收银台 → 支付回调自动上点，回调幂等）；闲鱼卡密兑换（整卡点数转入账户，一卡一用）。
- **点数流水**：注册赠送 / 购买 / 兑换 / 消费 / 退款全部记入 `point_ledger`，账户点数变动可追溯。
- **任务队列**：进程内并发队列（`JOB_CONCURRENCY` 可调），文件处理完保留 24 小时后自动清理。
- **新增工具**：在 `src/lib/pricing.ts` 加目录项 + 在 `src/lib/processors/index.ts` 加处理函数即可，前端页面自动生成。
- **接入真实支付**：实现 `src/lib/payment.ts` 的 `PayProvider` 接口（创建支付 + 回调验签），回调里调用 `markOrderPaid()`（已做幂等），再用 `PAY_PROVIDER` 环境变量切换。

## 部署

支持 Docker（推荐）与宝塔 / PM2 直跑，含备案、反代 HTTPS、备份与常见问题，见 [docs/DEPLOY.md](docs/DEPLOY.md)。仓库根目录自带 `Dockerfile`（已含 ffmpeg 与中文字体）。

## 文档

- [闲鱼商品文案与定价](docs/闲鱼文案与定价.md)
- [部署指南](docs/DEPLOY.md)
- [二期三期路线图](docs/ROADMAP.md)

## 红线提醒

不卖破解软件、不接代抢、不碰盗版资料与个人信息查询。工具站本身是合规生意，别在同一个店里混违规品。
