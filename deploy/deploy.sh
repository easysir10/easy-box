#!/usr/bin/env bash
# EasyBox 部署脚本（放在服务器 /data/easy-box/ 下，与本目录 compose.yaml/.env 同级）
# 用法：bash deploy.sh <完整镜像名:tag>
# 流程：拉新镜像 → 起/等 MySQL → mysqldump 备份(留 7 份) → 替换 app 容器 → 探活 60s
#       探活失败自动切回上一成功版本(.last-good)，数据安全优先于发布
set -euo pipefail
cd "$(dirname "$0")"

IMAGE="${1:?usage: deploy.sh <image:tag>}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
LAST_GOOD_FILE=".last-good"
BACKUP_DIR="backups"
KEEP_BACKUPS=7
MYSQL_WAIT=60
HEALTH_WAIT=60

log() { echo "[deploy $(date '+%F %T')] $*"; }

wait_mysql() {
  for _ in $(seq 1 $((MYSQL_WAIT / 5))); do
    state=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' \
      "$(docker compose ps -q mysql)" 2>/dev/null || echo "")
    [ "$state" = "healthy" ] && return 0
    sleep 5
  done
  return 1
}

wait_health() {
  for _ in $(seq 1 $((HEALTH_WAIT / 2))); do
    curl -fsS -o /dev/null "$HEALTH_URL" 2>/dev/null && return 0
    sleep 2
  done
  return 1
}

env_value() {
  local key="$1" line
  line="$(grep -E "^${key}=" .env | tail -n 1 || true)"
  line="${line#*=}"
  line="${line%$'\r'}"
  line="${line#\"}"; line="${line%\"}"
  line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}

# 新版本会在生产环境拒绝默认或过短凭据。提前校验可在替换容器前失败，
# 避免镜像已经拉取、数据库已经备份后才发现配置不满足要求。
validate_runtime_env() {
  local admin secret
  admin="$(env_value ADMIN_PASSWORD)"
  secret="$(env_value AUTH_SECRET)"
  if [ -z "$admin" ] || [ "$admin" = "admin123" ] || [ "${#admin}" -lt 12 ]; then
    log "CONFIG ERROR: ADMIN_PASSWORD 必须至少 12 位，且不能使用默认值/admin123"
    return 1
  fi
  if [ -z "$secret" ] || [ "$secret" = "change-me-to-a-long-random-string" ] || [ "${#secret}" -lt 32 ]; then
    log "CONFIG ERROR: AUTH_SECRET 必须至少 32 位随机字符，且不能使用示例值"
    return 1
  fi
  log "runtime config preflight ok"
}

backup_db() {
  mkdir -p "$BACKUP_DIR"
  local f="$BACKUP_DIR/easybox-$(date +%F-%H%M%S).sql.gz"
  docker compose exec -T mysql sh -c \
    'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --databases "$MYSQL_DATABASE"' \
    | gzip > "$f"
  [ -s "$f" ] || { log "backup file empty: $f"; return 1; }
  ls -1t "$BACKUP_DIR"/easybox-*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -f
  log "backup ok: $f ($(du -h "$f" | cut -f1))"
}

rollback() {
  local prev
  prev="$(cat "$LAST_GOOD_FILE" 2>/dev/null || true)"
  if [ -z "$prev" ]; then
    log "no last-good image recorded; cannot rollback automatically (manual intervention)"
    return 1
  fi
  log "rolling back to $prev"
  APP_IMAGE="$prev" docker compose up -d app
  wait_health && { log "rollback ok, serving $prev"; return 0; }
  return 1
}

main() {
  [ -f .env ] || { log ".env missing — create it from env.example first"; exit 1; }
  validate_runtime_env || { log "deploy aborted before touching the running container"; exit 1; }
  log "target image: $IMAGE"

  # 1. 拉新镜像（失败直接退出，线上容器未动）
  export APP_IMAGE="$IMAGE"
  docker compose pull app

  # 2. 确保 MySQL 运行且健康（首次部署时初始化）
  docker compose up -d mysql
  wait_mysql || { log "mysql not healthy within ${MYSQL_WAIT}s, abort"; exit 1; }

  # 3. 备份数据库（备份失败 = 部署中止）
  backup_db || { log "backup failed, abort deploy"; exit 1; }

  # 4. 替换应用容器并探活
  docker compose up -d app
  docker compose up -d caddy
  if wait_health; then
    cp "$LAST_GOOD_FILE" "$LAST_GOOD_FILE.prev" 2>/dev/null || true
    echo "$IMAGE" > "$LAST_GOOD_FILE"
    log "deploy ok: $IMAGE"
    # 清理旧镜像，保留当前版与上一版
    local repo="${IMAGE%%:*}" prev
    prev="$(cat "$LAST_GOOD_FILE.prev" 2>/dev/null || true)"
    docker images --format '{{.Repository}}:{{.Tag}}' \
      | grep -F "$repo" | grep -vF "$IMAGE" \
      | { [ -n "$prev" ] && grep -vF "$prev" || cat; } \
      | xargs -r docker image rm -f || true
  else
    log "health check FAILED after ${HEALTH_WAIT}s"
    log "recent app logs (tail):"
    docker compose logs --no-color --tail=100 app || true
    if rollback; then exit 2; else exit 3; fi
  fi
}

main "$@"
