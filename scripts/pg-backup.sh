#!/usr/bin/env bash
# PostgreSQL 逻辑备份（pg_dump 自定义格式）到 .run/backups/
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
PG_CONTAINER="${PG_CONTAINER:-aicoding-postgres}"
PG_USER="${POSTGRES_USER:-aicoding}"
PG_DB="${POSTGRES_DB:-aicoding}"
NACOS_DB="${NACOS_DB:-nacos}"
OUT_DIR="${1:-$ROOT/.run/backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$OUT_DIR/aicoding-$STAMP.dump"
docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$OUT"
NACOS_OUT="$OUT_DIR/nacos-$STAMP.dump"
if docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${NACOS_DB}'" | grep -q 1; then
  docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "${NACOS_DB}" -Fc > "$NACOS_OUT"
  echo "backup written: $OUT + $NACOS_OUT"
  ls -lh "$OUT" "$NACOS_OUT"
else
  echo "backup written: $OUT（Nacos 库 ${NACOS_DB} 不存在，已跳过）"
  ls -lh "$OUT"
fi
