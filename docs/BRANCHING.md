# EasyBox 分支规则优化方案

> 目标：main = 线上正在运行的版本，dev = 集成过渡分支；feat 不直接碰生产，发布节奏由「发布 PR」显式控制 —— 攒批、择时、可回滚，所有变更必过 CI。

## 一、现状与问题盘点

仓库实际状态（2026-12 盘点）：

- 长期分支两个：`main`、`dev`
- 实际工作流：短生命周期分支（`ci/bootstrap`、`cd/release-pipeline`、`limit/video-300mb`）→ PR 进 main → merge commit 合并
- CI 挂在 PR→main 与 push→main；Release 挂在 push→main 与 tag `v*`
- `dev` 分支：**0 个独有提交，落后 main 2 个提交，无任何 CI 覆盖**

| # | 问题 | 影响 |
|---|---|---|
| 1 | feat 合入 main 即自动发布 | 每合一个 feature 就碰一次生产：发布窗口不可控、生产变更零散（一批 feature 分好几次上线）、没有攒批的余地 |
| 2 | dev 名存实亡 | 双分支模型只有一半在运转：dev 落后 main 且无 CI 覆盖，没有承担集成职责 |
| 3 | main 无分支保护 | 「门禁前置」只是约定：可以直推 main 绕过 CI 直接触发发布 |
| 4 | 分支命名无规范 | `ci/`、`cd/`、`limit/` 前缀混用，无法从名字判断是功能、修复还是杂务 |
| 5 | merge commit 合并 + 无发布标识 | main 历史交错；「哪次 merge 对应哪次上线」要靠点开 commit 才知道 |
| 6 | tag 无保护 | 误推 `v*` tag 会直接触发一次发布流水线 |
| 7 | 无 PR 模板 | 变更动机 / 验证方式全凭记忆，隔周回看 PR 不知道当时为什么这么改 |

## 二、路线选型：两层模型（dev 过渡 + main 生产）

**核心诉求**：feat 合入不该直接触发发布，需要一个过渡分支把「开发完成」和「上线发布」两个动作分开。

| | 路线 A：主干开发（feat 直合 main） | 路线 B：两层模型（feat → dev → main）✅ |
|---|---|---|
| 发布频率 | 每次 merge 即发布 | 发布 = 手动发起 dev→main PR，攒批节奏自定 |
| 发布窗口 | 不可控 | 可控（避开运营高峰、备案期冻结等都可行） |
| 生产变更粒度 | 零散（一 feature 一次） | 原子化（一批一起上，回滚也是一批一起回） |
| 分支成本 | 最低 | +1 条 dev 同步纪律（见第六节防漂移） |
| 单人维护 | 最省事 | 多一步「开发布 PR」，成本可控 |

**关于「频繁发布是否致命」的客观判断**：现有 Release 已带自动备份、探活、自动回滚，单次发布的成本其实很低（约 5 分钟流水线 + 数秒重建容器）。真正的问题不是「发布挂了怎么办」，而是**「什么时候碰生产」这个决定权**——路线 A 里它被动绑在每次 merge 上，路线 B 里它收回到你手动发起发布 PR 的那一刻。对运营型小站（闲鱼引流、备案审核期），窗口可控和攒批有实际价值，所以选路线 B。

### 2.1 对照业界成熟方案

本方案不是自创流程，是 **GitLab Flow（环境分支变体）的单人精简版**：

| 方案 | 结构 | 为谁设计 | 对本项目 |
|---|---|---|---|
| **Git Flow**（2010） | master + develop + release/* + hotfix/* + feature/* | 多版本并行维护的客户端 / 嵌入式软件 | 站点只有一个线上版本，release/* 与多版本合流角色全部空转，过重，不用 |
| **GitHub Flow**（2011） | main + 短分支，PR 过 CI 即合入，**合入即部署** | 部署便宜且安全的 Web 项目 | 最简最成熟，即路线 A。攒批只能靠「攒 PR 择时合并」，但每次合并各自触发一次部署，没有原子批次、没有批量回滚 |
| **GitLab Flow**（2014） | GitHub Flow + 环境分支（staging → production） | 需要「上线动作」显式化的团队 | ✅ **本方案**：dev ≈ staging，main ≈ production，发布 PR ≈ 环境晋升 |
| **Trunk-Based**（DORA / 持续交付社区） | 单主干 + 极短分支 + feature flag | 高频发布、有 flag 基建的团队 | 「未完成功能不上线」靠 feature flag 而非分支；为小站引入 flag 系统不划算，不选 |

结论：**比本方案轻的（GitHub Flow）要牺牲原子批次和显式发布动作，比它重的（Git Flow）对单站点全是负担**。路线 B 就是这个诉求下的成熟标准答案。

若将来觉得「发布 PR」这个仪式也多余了（自动回滚已完全信任），可随时退回路线 A：删掉 dev、ci.yml 触发去掉 dev 即可，迁移是删法不是改法。

## 三、分支模型

```mermaid
flowchart LR
    A["feat / fix 短分支<br/>(从最新 dev 拉出)"] -->|"PR + CI 三件套<br/>→ Squash 合入"| B["dev 集成分支<br/>(push 跑全量门禁，不部署)"]
    B -->|"发布 PR：攒批、节奏自定<br/>CI 再验一遍 → merge commit 合入"| C["main 生产分支<br/>(push 即自动发布)"]
    H["hotfix 短分支<br/>(紧急修复，从最新 main 拉出)"] -->|"PR + CI → merge 直达 main"| C
    C --> D["自动发布：构建镜像 → 备份 → 部署 → 探活<br/>(探活失败自动回滚 last-good)"]
    C -.->|"发布 / 热修后<br/>main 合回 dev"| B
```

| 分支 | 定位 | 来源 | 去向 | 部署？ |
|---|---|---|---|---|
| `main` | 生产分支：内容 = 线上版本 | dev 发布 PR（唯一常态入口）、hotfix PR | — | ✅ push 即发布 |
| `dev` | 集成分支：内容 = 线上 + 未发布改动 | feat / fix PR | main（发布 PR） | ❌ 只验证不部署 |
| `<type>/<简述>` | 工作分支 | 最新 dev（hotfix 从 main） | dev（hotfix → main） | ❌ |

**不变量**：`main` 任何 commit = 线上正在（或将立即）运行的版本；`dev` 任何 commit = 已过全量门禁、随时可以发布的版本。两个词严格区分：dev 是「可发布」，main 才是「已发布」。

### 分支命名规范：`<type>/<简述>`

全小写、连字符分词、见名知义（可带 issue 号后缀如 `fix/smoke-guest-login-12`）：

| type | 用途 | 目标分支 | 示例 |
|---|---|---|---|
| `feat` | 新功能 / 新工具 | dev | `feat/audio-trim` |
| `fix` | 缺陷修复（非紧急） | dev | `fix/smoke-guest-login` |
| `perf` | 性能优化 | dev | `perf/sharp-image-cache` |
| `refactor` | 重构（无行为变化） | dev | `refactor/store-tx-helper` |
| `ci` | 流水线 / 构建脚本 | dev | `ci/dependabot-config` |
| `docs` | 文档 | dev | `docs/deploy-faq` |
| `chore` | 依赖升级 / 杂务 | dev | `chore/bump-next-15` |
| `hotfix` | 线上故障修复 | **main** | `hotfix/health-check-timeout` |

四条纪律：

1. **一分支一件事**：做到一半发现顺带要改别的，另开分支，不顺手混提。
2. **分支不过周**：存活超过一周说明粒度太大，拆小或同步最新 dev 再继续。
3. **合并即删**：feat / fix / hotfix 分支合并后删除；dev 常驻不删。
4. **WIP 不进 dev**：半成品提交留在 feat 分支（push feat 分支不触发 CI、更不触发部署），只有过门禁的完整变更才进 dev——否则 dev 的「随时可发布」不变量被打破，下次发布 PR 会把半成品带上生产。

## 四、发布节奏：发布 PR 就是发布开关

- **发布 = 手动发起 dev→main 的 PR** → CI 三件套再跑一遍（验证的是 dev 合流后的最终形态）→ merge → 自动发布。「什么时候碰生产」由这个动作显式决定。
- **攒批节奏自定**，一条纪律：**dev 攒批不过周**。周期太长会让发布 PR 变成巨型 diff、回滚粒度变粗、feature 之间相互等待。
- **发布 PR 标题 = 本批 release notes**，正文列清单：
  ```
  release: 视频上传上限调整 + 音频剪辑工具 + 冒烟测试修复

  - feat/audio-trim：音频剪辑工具（扣 1 点）
  - fix/smoke-guest-login：免注册登录偶发失败
  - ci/dependabot-config：依赖周更
  ```
- **版本标记（可选）**：想留版本号，就在发布 merge 的 commit 上补打 `v*` tag，Release 会额外生成语义化版本镜像 tag，方便「回滚到某个已知好版本」。

### merge 方式（关键，防历史重复）

| 合入方向 | 方式 | 理由 |
|---|---|---|
| feat/fix → dev | **Squash and merge** | dev 历史一个 PR 一个提交，发布 PR 的清单一目了然 |
| dev → main（发布 PR） | **Create a merge commit** | 保留祖先关系：merge commit = 一次发布的存档点，revert 一次发布 = revert 一个 merge commit；**不要用 Squash**，否则 dev 与 main 祖先关系断裂，下次发布 PR 会出现重复 diff |
| hotfix → main | **Create a merge commit** | 同上，存档点 + 可整体 revert |

因此 **main 不开启 Require linear history**（与 merge commit 兼容）；main 历史形状 = 一串「发布 merge commit + 其携带的 dev 提交」，天然按发布分批。

## 五、分支保护规则

> **可用性前提（2026-12 核实）**：分支保护与规则集在**公共仓库免费；私有仓库需要 GitHub Pro（约 $4/月）**。本仓库当前是「私有 + 免费」，API 确认功能不可用（`Upgrade to GitHub Pro or make this repository public`）。**决策（2026-12-21）：暂不做保护**——选第三项，靠流程纪律 + CI/CD 兜底（自动备份/探活/自动回滚不受影响，缺的只是「直推 main 被工具强制拦截」这道闸）；本节与配套开关的配置表格留作未来升级 Pro 或转公开后的执行清单。

### main —— 铁门

Settings → Branches → Add branch protection rule（新版界面在 Settings → Rules → Rulesets 等价配置），pattern 填 `main`：

| 规则 | 设置 | 理由 |
|---|---|---|
| Require a pull request before merging | ✅ | 关闭直推，发布只发生在 PR 里 |
| Require status checks to pass | ✅ 勾选 `typecheck · build · smoke`（搜 smoke 可找到） | 发布 PR 必须过全量门禁 |
| Require branches to be up to date | ✅ | 若 hotfix 刚进 main 而 dev 还没同步，发布 PR 会先被挡下强制同步——用工具强制执行第六节纪律 |
| Require linear history | ❌ **不开** | 发布 / 热修都用 merge commit，线性要求与之冲突 |
| Do not allow force pushes | ✅ | 保护已发布历史 |
| Do not allow deletions | ✅ | 防误删 |
| Require approvals | ❌ 不开 | 单人项目没有第二个人可审；PR + CI 绿灯就是这道门 |
| Bypass list（绕过名单） | 只保留自己 | 应急直推的唯一通道（见第十节） |

### dev —— 与 main 同规格，仅放宽 up-to-date

上一版曾建议「dev 允许直推、省仪式感」，审视后收紧：**半成品直推 dev 会破坏「dev = 随时可发布」不变量**，下次发布 PR 会把未完成改动带上生产。而 feat / fix 本来就走 PR，真正想直推 dev 的场景（改文档、改流水线）也完全可以在分支里走 PR，收紧的增量成本约等于零。因此 dev 用与 main 同一套保护，仅一处放宽：

| 规则 | 设置 | 说明 |
|---|---|---|
| Require a pull request before merging | ✅ | 同 main，关闭直推（应急走 bypass 名单） |
| Require status checks（`typecheck · build · smoke`） | ✅ | 同 main |
| Require branches to be up to date | ❌ **不开** | 唯一放宽点：单人节奏下强制 dev 频繁同步 main 只有摩擦，热修同步由第六节纪律人工执行 |
| Require linear history | ❌ | dev 历史是「squash 提交 + 热修回流 merge commit」的混合形态，本就不追求线性 |
| Do not allow force pushes / deletions | ✅ | 同 main |
| Bypass list | 只保留自己 | 同 main |

**配套开关：**

- Settings → General → Pull Requests → ✅ **Automatically delete head branches**（合并后自动删 feat 分支）。
- tag 保护改用**规则集**（旧 Protected tags 官方已宣布退役，2026-08-30 前迁移）：Settings → Rules → Rulesets → New ruleset → **Tag ruleset**，命名如 `protect-v-tags`，Target 选 Fast-forward pattern 填 `v*`，勾选 Restrict creations / updates / deletions，Bypass list 保留自己，状态设 Active——防误推 `v*` tag 触发发布流水线。

## 六、防漂移纪律：让「dev = main + 未发布改动」永远成立

两层模型唯一的心智负担是 dev 与 main 的同步，两条规则解决：

1. **发布后**：dev→main merge 完成后，dev 与 main 内容一致，无需任何动作（merge 保留了祖先关系）。
2. **热修后**：hotfix 合入 main 后，**立刻把 main 合回 dev**（本地 `git checkout dev && git merge main`，或直接在 GitHub 的 dev 页面点 Update branch），让 hotfix 进入下一个发布批次的内容基线。不同步不会让发布「冲掉」热修（三方合并会保留 main 上的热修），但会破坏「dev = main + 未发布」的心智模型，为后续冲突埋雷——所以作为硬纪律执行。

## 七、与 CI/CD 的对齐

**已落地**：`ci.yml` 触发条件已加入 dev（PR→dev、push→dev 都跑 typecheck + build + smoke），dev 任何变更都被全量验证，但只有 main 才触发部署。

**无需改动**：`release.yml` 保持只认 push main + tag `v*` + 手动——这保证「发布动作只存在于 main」，dev 上怎么折腾都碰不到生产。

可选增强：

**1. tag 发布守卫**：防止在非 main 提交（比如 dev 的提交）上误打 `v*` tag。在 `release.yml` 构建步骤前加：

```yaml
      - name: "Guard: tag must be on main"
        if: startsWith(github.ref, 'refs/tags/v')
        run: |
          git fetch origin main --quiet
          git merge-base --is-ancestor "$GITHUB_SHA" origin/main \
            || { echo "::error::tag 指向的提交不在 main 历史上，拒绝发布"; exit 1; }
```

**2. Dependabot 周更依赖 PR**：目标分支设为 dev，走同一套门禁攒进发布批次。见 [CI-CD.md](CI-CD.md) 落地清单第 6 条。

**3. 另一种控频手段（备选，不推荐现在用）**：不改分支模型，给 release.yml 的部署 job 挂 GitHub environment + required reviewer，镜像照常构建、部署前等人工确认。控频效果类似，但失去攒批语义（生产变更依旧零散），且发布记录分散在各次 push 里。仅当连「开发布 PR」都想省时再考虑。

## 八、提交与 PR 规范

### 提交信息（保持现有中文风格，加类型前缀）

格式：`<type>: 一句话说清改了什么、为什么`

```
✅ fix: 视频上传上限 500MB 降至 300MB（2G 内存服务器经内存缓冲，500MB 易触发 OOM）
✅ feat: 免注册临时账号，未登录输卡密自动建 guest_ 账号
❌ 修复 / update / 修改若干问题
```

### PR 规范

- **feat / fix PR**：目标分支 dev，标题 = 变更摘要（与最终 squash 进 dev 的提交信息一致）。
- **发布 PR**：目标分支 main，标题 `release: 本批内容摘要`，正文列清单（第四节模板）。
- **描述三要素**：动机（为什么改）/ 方案（关键决策）/ 验证（本地怎么验证过、CI 覆盖了什么、没覆盖什么）。
- 未完成的分支用 **Draft PR** 展示进度，不占 CI 关注。

新增 `.github/PULL_REQUEST_TEMPLATE.md`：

```markdown
## 动机

<!-- 为什么改：问题现象 / 需求来源 -->

## 方案

<!-- 怎么改的关键决策，两三句即可 -->

## 验证

<!-- 本地如何验证（命令 / 操作路径）；CI 三件套覆盖了什么、没覆盖什么 -->

- [ ] `npm run typecheck` 通过
- [ ] `npm run build` 通过
- [ ] 涉及工具链路时本地跑过 `node scripts/smoke.mjs`
```

## 九、落地清单

1. [x] `ci.yml` 触发条件加入 dev（PR→dev / push→dev）
2. [x] dev 对齐 main：已随 PR #4 合并自然完成（下方快进命令留档备查）：
   ```bash
   git checkout dev
   git merge --ff-only main
   git push origin dev
   ```
3. [ ]（暂缓，待升级 Pro 或转公开后按第五节表格执行）GitHub：main 分支保护 + tag ruleset 保护 `v*`（旧 Protected tags 已退役，步骤见第五节配套开关）+ 自动删除 head 分支——自动删除 head 分支这个开关不受计划限制，现在就可以在 Settings → General 打开
4. [ ]（暂缓，同上）GitHub：dev 分支保护（第五节 dev 表格：PR + CI 必过，不设 up-to-date）
5. [x] 新增 `.github/PULL_REQUEST_TEMPLATE.md`（已随 PR #4 合入）
6. [ ] Settings → General 确认 **Squash and merge** 可选（feat PR 用）；发布 PR 手动选 merge commit
7. [x] `release.yml` 加 tag 守卫（注意步骤名含冒号需加引号，否则整个 workflow 会被 GitHub 判为无效文件）
8. [ ] 全流程演练：两个小改动走 `feat/a`、`feat/b` → 分别 PR 进 dev（看 dev 上的 CI）→ 一次发布 PR 合入 main → 观察只触发这一次发布

## 十、应急与例外

- **线上故障不等 dev**：`hotfix/xxx` 从最新 **main** 拉出 → PR + CI → merge 进 main 自动发布 → 立刻按第六节把 main 合回 dev。发布后探活失败还有 `deploy.sh` 自动回滚 last-good 兜底，两道防线独立生效。
- **应急直推**：CI 基建本身坏了（如 workflow 语法错误导致所有 PR 卡死）时，从 bypass 名单直推修复。绕过 = 放弃门禁，事后必须补 PR 记录说明原因，或直接 revert。
- **回滚优先于修复**：线上故障第一反应是回滚，主路径走**镜像层**而非 git 层——`deploy.sh` 探活失败已自动回滚 last-good；手动回滚把 compose 的 `APP_IMAGE` 改回上一个 `sha-<短SHA>` 再 `up -d`（秒级、无构建、无冲突）。git revert 发布 merge commit 是次选：若其后的发布批次已合入 main，revert 会有冲突成本。修复本身走正常 feat/fix 流程，不要在生产上「先改了再说」。
- 不对着生产库跑冒烟、运行时密钥不进 CI / 镜像等约束沿用 [CI-CD.md](CI-CD.md) 第六、八节。
