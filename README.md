# 轻工具箱 (easy-box)

卡密点数制的在线工具箱，配合闲鱼按次收费虚拟商品使用：闲鱼挂商品 → 自动发货发卡密 → 买家到站激活点数 → 按次使用工具。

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
| 数据存储 | 本地 JSON 文件（`.data/db.json`），零外部数据库依赖 |
| 任务队列 | 进程内并发队列（`JOB_CONCURRENCY` 可调） |
| 运行环境 | Node.js ≥ 20（推荐 22）；Docker 镜像基于 `node:22-slim` |

## 本地开发

```bash
npm install
cp .env.example .env   # 修改 ADMIN_PASSWORD
npm run dev            # http://localhost:3000
```

生产运行：`npm run build && npm start`

后台：`/admin`（密码来自 `ADMIN_PASSWORD`，默认 `admin123`，部署必须修改）

冒烟测试：先启动服务（默认 `http://127.0.0.1:3111`），再 `node scripts/smoke.mjs`，自动走完「后台登录 → 生成卡密 → 激活 → 提交任务 → 轮询 → 下载」全流程。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `ADMIN_PASSWORD` | `admin123` | 后台管理密码，**部署必须修改** |
| `JOB_CONCURRENCY` | `2` | 同时处理的任务数（2核2G 用 2，4核4G 可到 4） |
| `NEXT_PUBLIC_SITE_NAME` | `轻工具箱` | 站点显示名称 |
| `FFMPEG_PATH` | 内置 ffmpeg-static | 可选手动指定 ffmpeg 路径 |

## 项目结构

```
src/
  app/
    admin/          后台管理（生成卡密 / 查看任务）
    api/
      auth/         卡密激活、会话、登出
      jobs/         任务提交与状态轮询
      files/        处理结果下载
      admin/        后台接口（登录 / 卡密 / 任务 / 统计）
    tools/[tool]/   工具页（由 pricing.ts 目录自动生成）
  components/       前端组件（工具列表 / 运行器 / 卡密状态 / 后台客户端）
  lib/
    pricing.ts      工具目录：扣点、参数、限额都在这定义
    processors/     处理函数：ffmpeg / pdf / images 实现
    queue.ts        进程内并发任务队列
    store.ts        JSON 文件存储（卡密、任务、点数）
    cleanup.ts      结果 24 小时自动清理
    auth.ts         卡密会话 / 管理员鉴权
  instrumentation.ts  启动时初始化存储、恢复中断任务、启动清理
scripts/smoke.mjs   全流程冒烟测试
docs/               部署指南 / 路线图 / 闲鱼运营文案
```

## 核心机制

- **卡密即账号**：无注册，输入卡密即登录（cookie 30 天），点数挂在卡密上。
- **按次扣点**：每个工具配置 `cost`，提交任务即扣点，**失败自动退点**。
- **任务队列**：进程内并发队列（`JOB_CONCURRENCY` 可调），文件处理完保留 24 小时后自动清理。
- **新增工具**：在 `src/lib/pricing.ts` 加目录项 + 在 `src/lib/processors/index.ts` 加处理函数即可，前端页面自动生成。

## 部署

支持 Docker（推荐）与宝塔 / PM2 直跑，含备案、反代 HTTPS、备份与常见问题，见 [docs/DEPLOY.md](docs/DEPLOY.md)。仓库根目录自带 `Dockerfile`（已含 ffmpeg 与中文字体）。

## 文档

- [闲鱼商品文案与定价](docs/闲鱼文案与定价.md)
- [部署指南](docs/DEPLOY.md)
- [二期三期路线图](docs/ROADMAP.md)

## 红线提醒

不卖破解软件、不接代抢、不碰盗版资料与个人信息查询。工具站本身是合规生意，别在同一个店里混违规品。
