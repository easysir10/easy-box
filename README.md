# EasyBox (easy-box)

用户账号制 + 点数计费的在线工具箱：免费工具和 AI 预览可不登录试用；注册送免费点数 → 闲鱼卡密兑换（在线购买默认关闭，`ONLINE_PURCHASE_ENABLED` 可恢复）→ 按次使用工具。任务中心见 `/tasks`。

## 已内置工具（28 个：4 个免费 + 4 个免费预览解锁 + 20 个按点计费）

| 工具 | 扣点 | 后端 |
|---|---|---|
| 视频压缩（可指定目标大小） | 2 | ffmpeg (H.264/AAC) |
| 视频格式转换（mov/mkv/avi→MP4） | 2 | ffmpeg |
| 视频片段截取 | 2 | ffmpeg |
| GIF 制作（视频/图片合成） | 2 | ffmpeg (palettegen) |
| 视频提取音频 | 1 | ffmpeg |
| 音频剪辑 | 1 | ffmpeg |
| 音频格式转换（flac/wav→MP3/M4A/WAV） | 1 | ffmpeg |
| PDF 合并 | 1 | pdf-lib |
| PDF 拆分/提取页 | 1 | pdf-lib |
| 图片转 PDF | 1 | pdf-lib + sharp |
| PDF 加页码 / 水印 | 1 | pdf-lib + sharp (SVG) |
| PDF 页面整理（排序 / 删除 / 旋转） | 1 | pdf-lib |
| PDF 转图片（PNG/JPG，最多 30 页） | 2 | Ghostscript |
| PDF 压缩到指定大小 | 2 | Ghostscript |
| 图片批量压缩 | 2 | sharp |
| 图片压到指定大小（报名照 KB 限制） | 2 | sharp 质量迭代 |
| 图片批量改尺寸 | 1 | sharp |
| 图片拼接长图 | 免费 | sharp |
| 长图切割 / 九宫格 | 免费 | sharp |
| 图片格式转换（HEIC/WebP/AVIF→JPG） | 1 | sharp (+ libheif) |
| 图片批量加水印 | 免费 | sharp (SVG 水印) |
| 图片批量改名 | 免费 | JSZip |
| 证件照制作（自定义像素、KB 区间、规格检查） | 预览免费 · 解锁 4 点 | onnxruntime (u2net) + sharp |
| AI 抠图（透明底 / 白底 / 电商主图画布） | 预览免费 · 解锁 2 点 | onnxruntime (u2net) + sharp |
| 图片文字识别 OCR（中/英 → TXT + Excel） | 预览免费 · 解锁 2 点 | tesseract.js |
| Office 转 PDF（Word/Excel/PPT） | 3 | LibreOffice headless |
| PDF 转 Word（文字层提取，可编辑） | 3 | pdfjs-dist + docx |
| 视频转字幕（SRT + 全文 TXT，视频可烧录） | 预览免费 · 解锁 4 点 | whisper.cpp + ffmpeg |

二期三期已预留目录项（监控订阅、电子请柬），后台可随时启用，见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 技术栈

| 类别 | 选型 |
|---|---|
| 框架 | Next.js 15（App Router）+ React 19 + TypeScript 5 |
| 样式 | Tailwind CSS 4 |
| 视频音频处理 | ffmpeg-static（npm 内置 ffmpeg，无需单独安装） |
| PDF 处理 | pdf-lib |
| 图片处理 | sharp |
| 打包下载 | JSZip |
| AI 抠图 / 证件照 | onnxruntime-node（u2net 模型本地 CPU 推理，`npm run download:models` 下载） |
| OCR 文字识别 | tesseract.js（本地语言包，默认中文+英文） |
| 文档转换 | LibreOffice（soffice headless，Docker 镜像内置）；PDF→Word 用 pdfjs-dist + docx |
| 语音转字幕 | whisper.cpp（Docker 镜像编译 whisper-cli，ggml-small 本地 CPU） |
| 数据存储 | MySQL（mysql2，启动自动建表，无需迁移工具） |
| 用户体系 | 邮箱验证码登录/注册一体（邮箱即账号，SMTP 发信零费用，mock/SMTP 渠道切换）；闲鱼买家可免注册：输卡密自动建临时账号（`guest_` 前缀），凭卡密可找回；管理员与历史账号保留账号密码登录；短信通道代码保留备用 |
| 支付 | 内置模拟收银台（`PAY_PROVIDER=mock`），支付渠道抽象层可扩展支付宝/微信/易支付 |
| 任务队列 | MySQL 持久化领取 + 进程内并发控制；默认总并发 2、重型任务并发 1，服务重启后可续跑 |
| 运行环境 | Node.js ≥ 20（推荐 22）；Docker 镜像基于 `node:22-slim` |

## 本地开发

```bash
npm install
cp .env.example .env   # 修改 ADMIN_PASSWORD、AUTH_SECRET 与 MySQL 连接
npm run download:models      # 证件照/AI 抠图/OCR/字幕所需模型（约 650MB，跳过则对应工具提示模型未就绪）
npm run build && npm start   # http://localhost:3000
```

需要一个可用的 MySQL 5.7+/8.0 实例；首次启动自动建表（users / cards / jobs / orders / point_ledger / settings）。

后台：`/admin`，用管理员账号密码登录。账号首次启动自动内置：用户名来自 `ADMIN_USERNAME`（默认 `admin`），密码来自 `ADMIN_PASSWORD`（默认 `admin123`，**部署必须修改**；改完 .env 重启即同步到账号，忘记密码也用它找回）。管理员账号在 users 表中 `role='admin'`，走与普通用户一致的登录会话。
充值页：`/recharge`（默认仅卡密兑换；开启在线购买后显示套餐购买 + 订单记录）

冒烟测试：先启动服务（默认 `http://127.0.0.1:3111`，需 `EMAIL_PROVIDER=mock`），再 `node scripts/smoke.mjs`，自动走完「后台登录 → 生成卡密 → 邮箱验证码注册 → 兑换卡密 → 免注册临时账号（兑换/找回/跑任务）→ 提交任务 → 下载」全流程；在线购买关闭时自动校验购买接口返回 403，`SMOKE_ONLINE_PURCHASE=1` 可连同模拟支付一起测。

故障恢复可选测试：容器运行时设置 `SMOKE_BASE` 与 `SMOKE_DOCKER_CONTAINER` 后执行 `node scripts/queue-recovery-smoke.mjs`；脚本会在重型视频任务处理中强制杀掉并重启容器，验证 MySQL 队列自动续跑且不重复扣费。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `ADMIN_USERNAME` | `admin` | 管理员用户名（首次启动自动内置账号） |
| `ADMIN_PASSWORD` | `admin123` | 管理员密码，**部署必须修改**；改后重启即同步，忘记密码用它找回 |
| `MYSQL_HOST` / `MYSQL_PORT` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DATABASE` | `127.0.0.1` / `3306` / `root` / 空 / `easy_box` | MySQL 连接配置 |
| `AUTH_SECRET` | 从 ADMIN_PASSWORD 派生 | 用户会话 Cookie 签名密钥，**部署必须修改** |
| `SIGNUP_BONUS_POINTS` | `2` | 新用户注册直送点数（首次启动写入数据库，之后在后台「站点设置」调整；建议低于闲鱼最低档卡密面值） |
| `TASK_BONUS_POINTS` | `0` | 首次提交时扣点的任务成功奖励（免费、预览、解锁不参与；可使用赠送点数提交）。仅初始化时读取，已有站点请在后台调整 |
| `EASYBOX_DATA_DIR` | `.data` | 任务文件目录，测试时使用独立目录和独立 MySQL 库，避免重启恢复或自动清理影响业务数据 |
| `FIRST_RECHARGE_BONUS_POINTS` | `0` | 在线购买首充加送点数，0 关闭（仅用户第一笔已付订单加送） |
| `XIANYU_KEYWORD` | 空 | 闲鱼搜索词：站内点数不足 / 兑换成功处引导买家回闲鱼搜索复购，空则不显示；不要填微信/QQ |
| `PAY_PROVIDER` | `mock` | 支付渠道：`mock` = 站内模拟收银台（仅 `ONLINE_PURCHASE_ENABLED=true` 时可达） |
| `EMAIL_PROVIDER` | `mock` | 邮箱验证码渠道（登录注册主通道）：`smtp` = QQ/163 邮箱 SMTP 发信（零费用）；`mock` = 验证码打印日志并回显前端（**部署必须切换 smtp**） |
| `EMAIL_SMTP_HOST` / `EMAIL_SMTP_PORT` / `EMAIL_SMTP_USER` / `EMAIL_SMTP_PASS` | 空 | SMTP 发信配置：QQ 邮箱 `smtp.qq.com:465`、163 邮箱 `smtp.163.com:465`，PASS 填「授权码」（非登录密码） |
| `SMS_PROVIDER` | `mock` | 备用短信通道（当前未在界面开放）：`aliyun` = 阿里云号码认证服务 SendSmsVerifyCode（赠送签名+赠送模板配套） |
| `ALIYUN_SMS_ACCESS_KEY_ID` / `ALIYUN_SMS_ACCESS_KEY_SECRET` | 空 | 阿里云 AccessKey（建议用仅授予短信权限的 RAM 子账号） |
| `ALIYUN_SMS_SIGN_NAME` / `ALIYUN_SMS_TEMPLATE_CODE` | 空 | 号码认证服务的赠送签名与赠送模板（如 100001，模板需含 `${code}` 与 `${min}` 变量） |
| `JOB_CONCURRENCY` | `2` | 同时处理的任务数（2核2G 用 2，4核4G 可到 4） |
| `HEAVY_JOB_CONCURRENCY` | `1` | 重型任务并发（视频/Office/Whisper/Ghostscript/AI/OCR）；2核2G 保持 1 |
| `NEXT_PUBLIC_SITE_NAME` | `EasyBox` | 站点显示名称（邮箱验证码邮件标题/发信人昵称也用它） |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | 站点对外地址（robots.txt / sitemap.xml 用），部署时改为正式域名 |
| `FFMPEG_PATH` | 内置 ffmpeg-static | 可选手动指定 ffmpeg 路径 |
| `REMBG_MODEL_PATH` | `models/u2net.onnx` | AI 抠图/证件照的 u2net 模型路径（`npm run download:models` 下载） |
| `GS_PATH` | PATH 或常见安装目录中的 Ghostscript | PDF 压缩可执行文件；Docker 镜像已内置 |
| `OCR_TESSDATA_PATH` | `models/tessdata` | OCR 语言包目录（chi_sim/eng，`npm run download:models` 下载） |
| `SOFFICE_PATH` | PATH 中的 soffice | Office 转 PDF 的 LibreOffice 可执行文件路径 |
| `FREE_JOB_USER_LIMIT` | `20` | 每账号每天免费任务（不扣点提交，含免费预览）次数上限；付费任务不受限 |
| `FREE_JOB_IP_LIMIT` | `40` | 每 IP 每天免费任务次数上限（防小号/脚本白嫖 CPU），24 小时滚动窗口 |
| `WHISPER_PATH` | Docker 内置 `/app/bin/whisper-cli` | 视频转字幕的 whisper.cpp 可执行文件路径 |
| `WHISPER_MODEL` | `models/ggml-small.bin` | whisper 模型路径（`npm run download:models` 下载，约 466MB） |

## 项目结构

```
src/
  app/
    admin/          后台管理（生成卡密 / 用户 / 订单 / 站点设置）
    solutions/      真实需求场景页（默认参数直达工具，接入 sitemap）
    recharge/       充值页（套餐购买 / 卡密兑换 / 订单记录）
    pay/[orderNo]/  模拟收银台（PAY_PROVIDER=mock 时使用）
    api/
      auth/         验证码登录/注册（邮箱）、密码登录、登出、会话、卡密兑换
      email/        邮箱验证码发送（限流）
      sms/          短信验证码发送（备用通道，当前未在界面开放）
      pay/          下单、订单状态、模拟支付回调
      jobs/         任务提交与状态轮询
      uploads/      4MB 分片会话、状态查询与分片续传
      events/       匿名转化漏斗事件采集
      files/        处理结果下载
      admin/        后台接口（登录 / 卡密 / 任务 / 用户 / 订单 / 设置 / 统计）
    tools/[tool]/   工具页（由 pricing.ts 目录自动生成）
  components/       前端组件（用户状态 / 工具列表 / 运行器 / 充值 / 收银台 / 后台客户端）
  lib/
    pricing.ts      工具目录：扣点、参数、限额、点数套餐都在这定义
    processors/     处理函数：ffmpeg / pdf / images 实现
    queue.ts        MySQL 持久化任务领取 + 轻重队列并发控制
    queuePolicy.ts  工具对应的轻量 / 重型队列分类
    uploads.ts      MySQL 上传会话、分片落盘、低内存合并与过期清理
    quote.ts        前后端共用报价函数（固定价与可选阶梯规则）
    analytics.ts    转化漏斗统计与事件保留期清理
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

- **用户账号**：邮箱验证码登录/注册一体，展示名脱敏。管理员与历史账号保留账号密码登录。注册默认送 2 点，首次扣点任务奖励默认关闭；保留一次性邮箱限制和同 IP 注册赠送上限。
- **计费**：创建任务与扣点、失败与退款、解锁与扣点分别在同一事务内完成。升级不自动调整历史余额，旧版本请核对失败任务与 `point_ledger` 中缺失或 `delta < 0` 的 `refund`，按实际扣款和已补偿金额人工对账。
- **文件管理**：已结束任务可从结果或最近任务中删除上传文件、预览和解锁文件，保留任务及点数记录，不返还成功任务费用。手机可打开单张 JPG/PNG/WebP 长按保存。
- **运营检查**：后台近 24 小时按提交时间统计用户、任务及其当前状态，解锁和退款按发生时间统计；7/30 天匿名转化漏斗包含总体阶段、按工具转化、每日趋势、渠道转化、平均耗时、失败数、解锁/兑换、退款与站内已付收入对账。依赖检查只验证文件或可执行程序是否存在，不代替实际推理测试。工具页进入兑换后返回原工具，也可使用 `/recharge?tool=video-compress`。
- **免注册临时账号**：闲鱼买家无需注册——未登录直接输卡密即自动创建临时账号（用户名 `guest_` 开头，无密码），卡密点数即时到账并可立即使用；点数用临时账号承载，不送注册赠送点。换设备 / 清缓存后重新输入同一张已用卡密即可找回该临时账号（卡密即凭证，仅临时账号支持，普通账号请用邮箱/密码登录）；临时账号也可在「账号设置」里设置密码转成长期账号。卡密投放渠道自动继承到临时账号，渠道统计不受影响。
- **试用账号**：未登录使用免费工具或预览时自动创建 0 点试用账号，不计入注册用户和同 IP 注册赠送上限。试用后找回已有卡密账号、或登录已有邮箱账号时，需确认后才会把近 24 小时未解锁的免费任务转到目标账号；不会合并余额。
- **提交与接续**：付费任务在上传前检查登录和余额。浏览器上传使用 4MB 分片逐片落盘，支持刷新后重新选择同一文件续传、取消与自动重试，不在服务端整包缓冲大视频；上传会话 24 小时过期，任务创建事务内一次性占用，重复提交不会重复扣费。结果页和任务中心仍可把已解锁文件交给下一个工具，由服务器复用，不必重新上传。任务中心支持筛选、分页、自动刷新、过期倒计时、失败重试和解锁。
- **充值两条路（在线购买默认关闭）**：`src/lib/pricing.ts` 中 `ONLINE_PURCHASE_ENABLED=false` 时对外仅呈现「卡密兑换」，收银台页与支付回调一并关闭（利于个人备案审核）；改为 true 即恢复网站在线购买（下单 → 收银台 → 支付回调自动上点，回调幂等，可配首充加送）。闲鱼卡密兑换（整卡点数转入账户，一卡一用，卡密可标投放渠道，未登录兑换自动建临时账号）。
- **闲鱼引流闭环**：卡密带渠道标签（如"闲鱼-视频压缩"）、注册链接带 `?ref=商品缩写`，后台「渠道引流效果」按渠道统计注册 / 兑换 / 付费；站内点数不足与兑换成功处显示「回闲鱼搜索「××」拍卡」引导复购（搜索词后台可配）。
- **点数流水**：注册赠送 / 首任务奖励 / 购买 / 首充奖励 / 兑换 / 消费 / 退款全部记入 `point_ledger`，账户点数变动可追溯。
- **任务队列**：任务状态以 MySQL 为准，worker 原子领取；默认总并发受 `JOB_CONCURRENCY=2` 控制，视频、Office、Whisper、Ghostscript、AI、OCR 等重型任务受 `HEAVY_JOB_CONCURRENCY=1` 单独限流。服务重启后 `queued/processing` 任务自动重排续跑，同一任务累计中断 3 次才失败退点。文件处理完保留 24 小时后自动清理。
- **证件照手动构图与抠图修边**：证件照增加人物高度占比、水平/垂直偏移；浏览器 Shape Detection API 可用时会把检测到的人脸框作为构图提示传给服务端，不支持时自动回退到 u2net 主体识别。透明抠图解锁后可在浏览器本地擦除/恢复、撤销、重置并导出 PNG，不会上传修复操作；为控制浏览器内存，修复画布限制约 400 万像素。
- **共同报价**：客户端展示、上传会话预检、任务扣费和解锁扣费统一走 `quoteTool()`，任务表保存报价快照；当前各工具仍保持原固定价，后续可按文件数量或大文件规则启用阶梯价。
- **场景流量**：`/solutions` 提供 18 个静态需求页，覆盖报名照 20/50KB、白底证件照、商品白底/透明底、800×800 批量改尺寸、视频/PDF 10/20MB 压缩、PDF 整理/转图片/合并、HEIC 转 JPG、提取音频、30 秒铃声与字幕等；链接会预填工具参数并纳入 sitemap。
- **免费工具与免费预览**：加水印/改名/拼图/切图完全免费（不扣点），承担引流；证件照、AI 抠图、OCR、视频转字幕走「页面看效果 + 免费下载预览件 + 扣点解锁完整件」——图像预览来自 `outputs/_pv/`（限分辨率的干净图，仅 `/api/jobs/[id]/preview` 按登录者内嵌展示，不进下载列表），免费下载为带水印/截断版，完整件存 `outputs/_locked/` 仅解锁后可下载；解锁记录在 `job_unlocks` 表（job_id 主键防重复扣点）。
- **新增工具**：在 `src/lib/pricing.ts` 加目录项 + 在 `src/lib/processors/index.ts` 加处理函数即可，前端页面自动生成。
- **接入真实支付**：先将 `src/lib/pricing.ts` 的 `ONLINE_PURCHASE_ENABLED` 改为 true 恢复购买入口，再实现 `src/lib/payment.ts` 的 `PayProvider` 接口（创建支付 + 回调验签），回调里调用 `markOrderPaid()`（已做幂等），最后用 `PAY_PROVIDER` 环境变量切换。

## 部署

支持 Docker（推荐）与宝塔 / PM2 直跑，含备案、反代 HTTPS、备份与常见问题，见 [docs/DEPLOY.md](docs/DEPLOY.md)。仓库根目录自带 `Dockerfile`（已含 ffmpeg、Ghostscript、中文字体、LibreOffice、whisper.cpp 语音识别引擎；AI 模型在构建时自动下载）。宝塔/PM2 直跑需自装 LibreOffice、Ghostscript 与编译 whisper.cpp（或改用 `WHISPER_PATH` / `GS_PATH` 指向预编译产物），AI 模型用 `npm run download:models` 下载。

## 文档

- [分支与协作规范](docs/BRANCHING.md)
- [CI/CD 方案设计](docs/CI-CD.md)
- [闲鱼商品文案与定价](docs/闲鱼文案与定价.md)
- [部署指南](docs/DEPLOY.md)
- [二期三期路线图](docs/ROADMAP.md)

## 红线提醒

不卖破解软件、不接代抢、不碰盗版资料与个人信息查询。工具站本身是合规生意，别在同一个店里混违规品。
