# EasyBox

[![CI](https://github.com/easysir10/easy-box/actions/workflows/ci.yml/badge.svg)](https://github.com/easysir10/easy-box/actions/workflows/ci.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000.svg)](https://nextjs.org/)
[![Website](https://img.shields.io/badge/website-box.easysir10.com-0ea5e9.svg)](https://box.easysir10.com)

EasyBox 是一套面向日常文件处理场景的免费在线工具箱，提供视频压缩与转码、PDF 处理、图片批量处理、OCR、证件照、Office 转 PDF、音频处理和视频字幕等功能。

项目采用 AGPL-3.0-only 许可证。在线服务不提供站内支付、充值或卡密兑换，全部工具在每日免费额度内使用。

在线体验：[https://box.easysir10.com](https://box.easysir10.com)

![EasyBox 首页](docs/assets/home.png)

## 功能

- 视频压缩、格式转换、片段截取、音频提取、GIF 制作和字幕识别
- PDF 合并、拆分、压缩、页面整理、加水印、转图片和文字层转 Word
- 图片压缩、指定 KB、改尺寸、格式转换、拼接、切九宫格、批量改名和加水印
- AI 抠图、证件照换底色与排版、OCR
- Office 转 PDF、音频裁剪和格式转换

所有文件处理均在服务端完成，部分质量检查、证件照和抠图修边在浏览器本地完成。OCR、抠图和字幕识别默认使用本地模型。

### 工具页预览

![EasyBox 图片批量压缩工具页](docs/assets/tool-page.png)

## 免费额度

防滥用额度按进程内 24 小时固定窗口计算，默认值如下：

| 范围 | 普通任务 | 重任务 |
| --- | ---: | ---: |
| 每个账号 | 20 次 | 4 次 |
| 每个 IP | 40 次 | 6 次 |

未登录访客每个 IP 每 24 小时最多创建 8 个试用账号。可通过 `FREE_JOB_USER_LIMIT`、`FREE_JOB_IP_LIMIT`、`FREE_HEAVY_USER_LIMIT`、`FREE_HEAVY_IP_LIMIT` 和 `FREE_ANON_IP_LIMIT` 调整。

限额存储在当前 Node.js 进程内，适用于单实例部署；重启会清零，多实例之间不共享计数。

## 文件保留

- 任务结束后自动清理上传文件和输出文件，正常约 24 小时，受定时巡检影响会有短暂延迟。
- 清理巡检遗漏的孤立文件最长保留 48 小时。
- 用户可以在任务完成后立即手动删除服务器文件。
- 账号、任务元数据、历史订单和点数流水不会随文件一起删除。

完整说明见[隐私政策](src/app/privacy/page.tsx)和[服务条款](src/app/terms/page.tsx)。

## 技术栈

- Next.js 15、React 19、TypeScript、Tailwind CSS 4
- MySQL 8
- ffmpeg、sharp、pdf-lib、pdfjs-dist
- Ghostscript、LibreOffice、whisper.cpp
- onnxruntime-node、U²-Net、Tesseract.js

## 本地开发

环境要求：Node.js 22、MySQL 8，以及可用的 Ghostscript 和 LibreOffice。没有这些可选依赖时，对应工具会提示未就绪，其他工具仍可运行。

```bash
npm install
cp .env.example .env
npm run download:models
npm run build
npm start
```

生产环境启动前必须填写：

- `ADMIN_PASSWORD`：至少 12 位，不得使用默认值；
- `AUTH_SECRET`：至少 32 位随机字符；
- `MYSQL_*`：可用的 MySQL 连接信息；
- 正式邮箱发信使用 `EMAIL_PROVIDER=smtp` 并配置 `EMAIL_SMTP_*`。

首次启动会自动创建数据库表。管理后台位于 `/admin`。

## Docker

```bash
docker build -t easy-box .
docker run -d --name easy-box \
  -p 3000:3000 \
  -v /data/easy-box/.data:/app/.data \
  --env-file .env \
  easy-box
```

镜像构建时会编译 whisper.cpp，并下载约 650 MB 的 OCR、抠图和字幕模型。生产编排示例见 [deploy/compose.yaml](deploy/compose.yaml)，部署说明见 [docs/DEPLOY.md](docs/DEPLOY.md)。

## 测试

```bash
npm run typecheck
npm run build
```

带数据库的端到端冒烟测试：

```bash
# 先按 .env.example 启动服务，测试环境需要 EMAIL_PROVIDER=mock
SMOKE_BASE=http://127.0.0.1:3111 \
SMOKE_ADMIN_PASSWORD='服务端使用的管理员密码' \
npm run smoke
```

测试会验证免费任务、账号登录、旧购买/卡密接口停用和文件删除。

## 目录结构

```text
src/app/            页面与 API 路由
src/components/     前端交互组件
src/lib/pricing.ts  工具目录与社区免费版开关
src/lib/freeQuota.ts 免费额度规则
src/lib/processors/ 文件处理实现
src/lib/queue.ts    MySQL 持久化任务队列
deploy/             Docker Compose、Caddy 和发布脚本示例
scripts/            模型下载与冒烟测试
```

## 许可证与第三方组件

本项目以 **AGPL-3.0-only** 发布，完整条款见 [LICENSE](LICENSE)。通过网络向用户提供修改后的版本时，需要按照 AGPL 第 13 条向用户提供对应源码。

项目依赖的 npm 包、系统程序、模型和字体适用各自许可证，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。AGPL 不会替代或扩大这些第三方许可证授予的权利。

## 参与贡献

提交代码前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。使用与支持渠道见 [SUPPORT.md](SUPPORT.md)，安全漏洞请按照 [SECURITY.md](SECURITY.md) 私下报告，不要先公开创建 Issue。

## 联系

- 公开运营者：easysir10
- 联系邮箱：easysir10@qq.com
- 源码仓库：<https://github.com/easysir10/easy-box>
