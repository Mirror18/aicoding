#!/usr/bin/env bash
# PostgreSQL 逻辑备份（pg_dump 自定义格式）到 .run/backups/
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_CONTAINER="${PG_CONTAINER:-aicoding-postgres}"
PG_USER="${POSTGRES_USER:-aicoding}"
PG_DB="${POSTGRES_DB:-aicoding}"
OUT_DIR="${1:-$ROOT/.run/backups}"
mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$OUT_DIR/aicoding-$STAMP.dump"
docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$OUT"
echo "backup written: $OUT"
ls -lh "$OUT"
