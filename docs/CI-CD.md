# EasyBox CI/CD 方案设计

> 目标：PR 合入前自动验证质量，main 分支保持「随时可发布」，发布动作一条流水线完成（构建镜像 → 推仓库 → 部署 → 探活 → 失败自动回滚），单人可维护，不引入自建 CI 服务器。

## 一、现状盘点

| 已有能力 | 说明 |
|---|---|
| `Dockerfile` | `node:22-slim` + 中文字体 + libheif，镜像即交付物，具备容器化发布基础 |
| `scripts/smoke.mjs` | 全流程冒烟测试（后台登录 → 卡密 → 注册 → 任务 → 支付 → 下载），是最有价值的质量门禁 |
| `GET /api/health` | 探活接口（含数据库连通性检查，异常返回 503），可直接做部署后健康门禁 |
| 启动自动建表 | 无独立迁移工具，部署不涉及迁移步骤（但结构变更需注意，见第八节） |
| GitHub 托管 | `github.com/easysir10/easy-box`，天然适用 GitHub Actions，零自建成本 |

| 缺失项 | 方案中补齐 |
|---|---|
| 无 typecheck / lint 脚本 | 加 `npm run typecheck`（tsc --noEmit）作为最低成本门禁 |
| 无 CI 配置 | 新增 `.github/workflows/ci.yml` |
| 无自动化发布 | 新增 `.github/workflows/release.yml` + 服务器侧 `deploy.sh` / `compose.yaml` |
| 无镜像仓库 | GHCR 或阿里云 ACR（见第五节选型） |

## 二、目标与原则

1. **门禁前置**：PR 必须过「类型检查 + 生产构建 + 冒烟测试」才能合入；main 任何 commit 都等价于一个可运行版本。
2. **镜像即版本**：所有部署以不可变镜像 tag（commit 短 SHA）为单位，回滚 = 换 tag 重启。
3. **数据安全第一**：每次部署前自动 `mysqldump` 备份（保留近 7 份），失败再谈回滚，数据永远可恢复。
4. **宁简勿繁**：单人小项目，两个 workflow 文件 + 一个部署脚本解决问题；不引入 K8s、ArgoCD 等超出体量的组件。

## 三、整体流水线

```mermaid
flowchart TD
    subgraph CI["① CI 质量门禁 · ci.yml（PR → main / push main 触发）"]
        A["feature 分支提交代码"] --> B["创建 PR，触发 CI"]
        B --> C["npm ci（依赖缓存）"]
        C --> D["tsc --noEmit 类型检查"]
        D --> E["next build 生产构建"]
        E --> F["冒烟测试：起 MySQL 8 service + 全 mock 渠道，npm start 后跑 scripts/smoke.mjs"]
        F --> G{"全部门禁通过？"}
        G -- "否" --> B2["修复代码重新提交"] --> B
        G -- "是" --> H["合并 PR 进 main"]
    end
    subgraph CD["② Release 自动发布 · release.yml（push main / tag v* 触发）"]
        I["docker buildx 构建镜像（gha layer 缓存，NEXT_PUBLIC_* 走 build-args）"] --> J["推送镜像仓库：sha-短SHA（不可变）+ latest（tag 发布另加版本 tag）"]
        J --> K["SSH 到服务器执行 deploy.sh（CI 只传镜像 tag）"]
        K --> L["docker compose pull"]
        L --> M["mysqldump 备份（保留近 7 份）"]
        M --> N["compose up -d 以 sha-tag 重建容器"]
        N --> O{"GET /api/health 探活（60s 轮询）"}
        O -- "通过" --> P["记录 last-good tag → 通知发布成功"]
        O -- "失败" --> Q["自动回滚：镜像切回 last-good → up -d"]
        Q --> R{"再次探活恢复？"}
        R -- "是" --> S["通知：已自动回滚，人工跟进"]
        R -- "否" --> T["流水线标红 + 告警，人工介入（备份在手）"]
    end
    H --> I
```

tag 发布（`v*`）走同一条 Release 流水线，额外打语义化版本 tag，便于「回滚到某个已知好版本」。

## 四、CI 详细设计（`.github/workflows/ci.yml`）

**触发**：`pull_request` → main；`push` → main。

**job：build-and-smoke**（单 job 串联，复用构建产物，总时长可控在 ~5 分钟）

| 步骤 | 命令 / 配置 | 说明 |
|---|---|---|
| 环境 | `ubuntu-latest` + `node 22`，`cache: npm` | 与 Dockerfile 的 node 版本对齐 |
| 安装 | `npm ci` | 锁定依赖树 |
| 类型检查 | `npm run typecheck` | 需在 package.json 新增 `typecheck: tsc --noEmit` |
| 生产构建 | `npm run build` | 验证 Next.js 构建通过（含 Edge 编译分支） |
| 起依赖 | `services: mysql:8`，健康检查就绪后建库 `easy_box` | 冒烟需要真实 MySQL |
| 起服务 | `PORT=3111 EMAIL_PROVIDER=mock PAY_PROVIDER=mock SMS_PROVIDER=mock MYSQL_*=... npm start` | 全 mock 渠道，不发真实邮件/短信 |
| 等待就绪 | 轮询 `GET /api/health` 直到 200 | 复用线上探活接口 |
| 冒烟 | `node scripts/smoke.mjs` | 全流程断言，任何 FAIL 即门禁失败 |

要点：
- 冒烟中的 ffmpeg 用例走 `ffmpeg-static`（npm 自带二进制），runner 无需装 ffmpeg；若后续冒烟加入「中文水印」用例，给 job 加 `apt-get install fonts-noto-cjk` 即可。
- `NEXT_PUBLIC_*` 变量在构建期固化，CI 里用占位默认值即可，不影响冒烟。

## 五、CD 详细设计（`.github/workflows/release.yml`）

### 5.1 镜像仓库选型

| 选项 | 费用 | 国内服务器拉取 | 适用 |
|---|---|---|---|
| **阿里云 ACR 个人版**（推荐） | 免费（有配额） | 快，同地域近内网 | 服务器在国内（当前部署形态，文档提到 2核2G 国内 VPS） |
| GHCR | 免费（公开镜像） | 慢且不稳，需配镜像加速 | 服务器在海外 |

> 服务器在国内就选 ACR：发布流水线推镜像走公网没问题，服务器拉镜像走内网又快又稳。两个仓库可并存，改两个环境变量即可切换。

### 5.2 镜像 tag 策略

| tag | 触发 | 用途 |
|---|---|---|
| `sha-<短SHA>` | 每次 push main / 打 tag | 不可变，回滚的实际单位 |
| `latest` | 每次 push main | 服务器「跟最新」的默认引用 |
| `v1.2.3` | push tag `v*` | 语义化版本，标记已知好版本 |

### 5.3 发布步骤（push main 或 tag `v*` 自动触发）

1. **构建推送**：docker buildx 构建并推送（layer 缓存挂 `cache-from/cache-to: gha`）；`NEXT_PUBLIC_SITE_URL` 等构建期变量经 `build-args` 注入。
2. **部署**（SSH 到服务器执行 `deploy.sh`，脚本内容预置在服务器，CI 只传镜像 tag）：
   - `docker compose pull`
   - `mysqldump` 备份到 `/backup/easybox-$(date +%F-%H%M).sql.gz`，清理 7 天前的备份
   - `docker compose up -d`（compose 指定 `sha-<tag>` 镜像，重建容器）
   - 探活：60s 内轮询 `GET /api/health`，非 200 视为失败
3. **自动回滚**：探活失败 → 把 compose 的镜像 tag 切回上一版（`previous_tag` 由 deploy.sh 每次成功后记录到 `/data/easy-box/last-good`）→ 重新 `up -d` → 再探活 → 仍失败则终止并以非零码退出，GitHub Actions 标红 + 通知。
4. **通知**（可选）：企业微信/Bark webhook 推送「版本 + 结果 + 耗时」。

### 5.4 服务器侧约定

- 部署目录 `/data/easy-box/`：`compose.yaml` + `.env`（真实密钥只存这里，永不入库）+ `.data/`（结果文件卷）。
- compose 健康检查：`healthcheck: curl -f http://localhost:3000/api/health`，配 `restart: unless-stopped`。
- SSH 账号：专用部署账号，仅授予 docker 命令权限（可选强化）；CI 侧私钥存 GitHub Secrets。

### 5.5 备选路线：宝塔 / PM2（不推荐但保留）

`git pull → npm ci → npm run build → pm2 reload easy-box`，脚本化后也能一键发布，但：没有不可变版本单位、回滚要靠 git revert 重构建、构建发生在生产机上（2核2G 构建吃力）。仅当坚持不上 Docker 时使用。

## 六、Secrets / Variables 清单

| 名称 | 类型 | 内容 |
|---|---|---|
| `REGISTRY_USERNAME` / `REGISTRY_PASSWORD` | Secret | ACR 个人版账号（或 GHCR 用 `GITHUB_TOKEN`，无需配置） |
| `REGISTRY` / `IMAGE_REPO` | Variable | 如 `registry.cn-hangzhou.aliyuncs.com` / `easysir/easy-box` |
| `DEPLOY_HOST` / `DEPLOY_USER` / `DEPLOY_SSH_KEY` | Secret | 服务器地址 / 部署账号 / 私钥 |
| `DEPLOY_PATH` | Variable | 服务器部署目录，默认 `/data/easy-box` |
| `NOTIFY_WEBHOOK` | Secret（可选） | 通知渠道 webhook |

安全约束：`ADMIN_PASSWORD`、`AUTH_SECRET`、`MYSQL_PASSWORD`、SMTP 授权码等运行时密钥**只存在于服务器 `.env`**，不进 CI、不进镜像（`.dockerignore` 已排除 `.env`）。

## 七、缓存与提速

| 缓存点 | 手段 | 收益 |
|---|---|---|
| npm 依赖 | `actions/setup-node` 的 `cache: npm` | 安装从 ~1min 降到 ~10s |
| Next.js 构建 | 缓存 `.next/cache`（actions/cache） | 二次构建提速明显 |
| Docker layer | buildx `cache-from/cache-to: type=gha` | 依赖层不变时镜像构建秒级 |

## 八、风险与注意事项

1. **数据库结构变更**：当前靠启动自动建表（只建不删不改）。未来若改列/加列，必须在方案上补迁移机制（如 `scripts/migrate.mjs` + 启动时执行），CI 里加「老库 + 新代码」启动验证用例——在出现第一次结构变更前不用动手，但要有意识。
2. **构建期固化的 `NEXT_PUBLIC_*`**：换域名要重新出镜像（改 release.yml 的 build-args 再触发一次），或改为运行时注入方案（window 注入 / 接口下发），现阶段选前者，简单够用。
3. **单机发布的秒级中断**：`compose up -d` 重建容器有数秒不可用，工具站可接受；若不可接受，二期用「新旧容器并存 + nginx 切 upstream」的蓝绿脚本。
4. **冒烟对数据的假设**：冒烟依赖全新库（admin 账号、赠送点数逻辑），CI 每次起全新 MySQL 天然满足；不要对着生产库跑冒烟。

## 九、落地实施清单

1. [ ] `package.json` 增加 `"typecheck": "tsc --noEmit"`
2. [ ] 新增 `.github/workflows/ci.yml`（PR + main：typecheck → build → 冒烟）
3. [ ] 服务器准备：装 Docker，开 ACR 个人版，建 `/data/easy-box`（compose.yaml + .env + deploy.sh），配置 SSH 部署账号
4. [ ] 新增 `.github/workflows/release.yml`（push main / tag：构建推送 → SSH 部署 → 探活 → 回滚），并配置第六节 Secrets
5. [ ] 首次发布：观察探活与备份产物；手动演练一次「回滚到上一 tag」
6. [ ]（可选）通知 webhook、Dependabot 周更依赖 PR

## 十、二期可选增强

- ESLint + Prettier 进门禁（当前零 lint 配置，先靠 tsc 兜底）
- PR 预览环境（需要第二台机器或容器平台，单机阶段跳过）
- Watchtower 定时拉镜像替代 SSH 部署（省 Secrets，但失去部署前备份与探活回滚，不推荐现在换）
- 每周定时任务：`npm audit` + 依赖升级 PR + 「最新镜像在干净环境起服务跑冒烟」的镜像级回归
