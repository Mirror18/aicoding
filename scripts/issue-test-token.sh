#!/usr/bin/env bash
# 发放测试 Token（鉴权开启后供 smoke.sh / start-all.sh / 单测使用）。
# 仅用于 dev/test 环境；生产环境禁止创建测试账号。
set -euo pipefail

GATEWAY_URL="${AICODING_GATEWAY_URL:-http://127.0.0.1:18088}"
TEST_USER="${AICODING_INIT_ADMIN_USER:-${AICODING_TEST_ADMIN_USER:-admin}}"
TEST_PASS="${AICODING_INIT_ADMIN_PASSWORD:-${AICODING_TEST_ADMIN_PASSWORD:-admin123456}}"
OUT_FILE="${AICODING_TEST_TOKEN_FILE:-/tmp/aicoding-test-token.json}"

if [[ "${AICODING_ENV:-dev}" == "prod" ]]; then
  echo "ERROR: 禁止在生产环境发放测试 Token" >&2
  exit 1
fi

resp=$(curl -fsS -m 15 -X POST "${GATEWAY_URL}/auth/api/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"${TEST_USER}\",\"password\":\"${TEST_PASS}\"}")

token=$(python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("data",d).get("access_token",""))' <<< "$resp")
if [[ -z "$token" ]]; then
  echo "ERROR: 登录未返回 access_token: $resp" >&2
  exit 1
fi
printf '%s' "$resp" > "$OUT_FILE"
echo "$token"
