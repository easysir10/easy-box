# 部署指南

## 前置说明

- 国内服务器必须完成 **域名备案** 才能用 80/443 提供服务；不想备案可用香港/海外服务器，但内地访问速度略差。
- 部署后第一件事：**修改 ADMIN_PASSWORD**。卡密等于钱，`.data/db.json` 要定期备份。

## 方式一：Docker（推荐）

```bash
docker build -t easy-box .

docker run -d --name easy-box \
  -p 3000:3000 \
  -v /data/easy-box/.data:/app/.data \
  -e ADMIN_PASSWORD=换成强密码 \
  -e JOB_CONCURRENCY=2 \
  --restart unless-stopped \
  easy-box
```

镜像内已包含 ffmpeg（ffmpeg-static）和中文字体（水印依赖）。

## 方式二：宝塔 / PM2 直跑

```bash
npm install
npm run build
pm2 start npm --name easy-box -- start
```

- Node ≥ 20（推荐 22）。
- Linux 需安装 ffmpeg：`apt install ffmpeg`（或继续用内置 ffmpeg-static，无需安装）。
- 水印是中文时需要系统有中文字体：`apt install fonts-noto-cjk`。

## 反向代理 + HTTPS

- 宝塔：新建站点 → 反向代理到 `127.0.0.1:3000` → 申请 SSL 证书。
- Nginx 手动配置时注意 `client_max_body_size 600m;`（视频上传 500MB 上限）。

## 性能与容量

| 项目 | 默认 | 调整 |
|---|---|---|
| 并发任务数 | `JOB_CONCURRENCY=2` | 2核2G 用 2；4核4G 可到 4 |
| 单文件上限 | 500MB（视频）/ 100MB（PDF）/ 20MB（图片） | `src/lib/pricing.ts` 里 `maxSizeMB` |
| 批量文件数 | 20~200 个/次 | 同上 `maxFiles` |
| 结果保留 | 24 小时自动清理 | `src/lib/cleanup.ts` 的 RETAIN_MS |

注意：上传目前经内存缓冲（`formData()`），500MB 视频约需 1GB 空闲内存，2G 内存的机器建议把视频上限降到 300MB（`pricing.ts`）。

## 备份

只有两个东西需要备份：

1. `.data/db.json` —— 全部卡密与任务记录（**丢了这个=丢了所有库存卡密**）。
2. `.data/outputs/` —— 未过期的处理结果（可选，会自动过期）。

crontab 示例：`0 4 * * * cp /data/easy-box/.data/db.json /backup/db-$(date +\%F).json`

## 常见问题

- **水印中文变方块**：系统缺中文字体，装 `fonts-noto-cjk`。
- **大视频提交后无响应**：检查反代 `client_max_body_size` 和内存。
- **卡密没扣点/没退点**：看 `.data/db.json` 是否可写（磁盘满会静默失败）。
