#!/usr/bin/env bash
# 一键拉起 L0–L5 + ops 代理（本地联调 / 冒烟用），共享同一个 AICODING_TRACE_DIR。
#
# 用法：
#   ./scripts/up.sh                 # 默认 trace 目录：<repo>/traces
#   AICODING_GATEWAY_KEY=sk-aic-... ./scripts/up.sh
#   AICODING_DEV_LOCAL=1 ./scripts/up.sh   # 由 dev-up.sh 调用：业务配置走 Nacos、Trace 写 PG
#
# 说明：
#   - 未设置 AICODING_GATEWAY_KEY 时，会在 L1 起来后自动签发一个本地 Key；
#   - 已在健康运行的服务会被跳过（不重复启动）；
#   - 不启动平台横切服务（api-gateway/Java 5/Nacos），全平台形态用 dev-up.sh / compose-up.sh；
#   - 停止服务：./scripts/down.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
PID_DIR="$RUN_DIR/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

export AICODING_TRACE_DIR="${AICODING_TRACE_DIR:-$ROOT/traces}"

# 密钥与部署引导 env（Nacos 配置通过 ${VAR:default} 引用；非密钥业务配置见 deploy/nacos/configs.yml）
export POSTGRES_USER="${POSTGRES_USER:-aicoding}"
export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-aicoding}"
export POSTGRES_DB="${POSTGRES_DB:-aicoding}"
export REDIS_PASSWORD="${REDIS_PASSWORD:-aicoding-redis}"
export RABBITMQ_USER="${RABBITMQ_USER:-aicoding}"
export RABBITMQ_PASSWORD="${RABBITMQ_PASSWORD:-aicoding}"
export SEAWEEDFS_S3_KEY="${SEAWEEDFS_S3_KEY:-aicoding}"
export SEAWEEDFS_S3_SECRET="${SEAWEEDFS_S3_SECRET:-aicoding-s3-secret}"
export AICODING_JWT_SECRET="${AICODING_JWT_SECRET:-aicoding-local-jwt-secret-please-change-in-production-32chars}"
export AICODING_L1_ADMIN_TOKEN="${AICODING_L1_ADMIN_TOKEN:-local-l1-admin-token}"
export AICODING_INIT_ADMIN_USER="${AICODING_INIT_ADMIN_USER:-${AICODING_TEST_ADMIN_USER:-admin}}"
export AICODING_INIT_ADMIN_PASSWORD="${AICODING_INIT_ADMIN_PASSWORD:-${AICODING_TEST_ADMIN_PASSWORD:-admin123456}}"
export AICODING_INIT_ADMIN_TENANT="${AICODING_INIT_ADMIN_TENANT:-default}"

# Nacos 托管键：dev-local 形态不注入默认值并清除继承覆盖，确保与 compose 同一条配置路径
NACOS_MANAGED_KEYS=(
  AICODING_L1_DATABASE_URL AICODING_L2_DATABASE_URL AICODING_L3_DATABASE_URL AICODING_L4_DATABASE_URL
  AICODING_L1_DB_SCHEMA AICODING_L2_DB_SCHEMA AICODING_L3_DB_SCHEMA AICODING_L4_DB_SCHEMA
  AICODING_REDIS_URL AICODING_RABBITMQ_URL AICODING_RABBITMQ_EXCHANGE
  AICODING_GATEWAY_URL AICODING_AGENT_URL AICODING_WORKFLOW_URL
  AICODING_DEFAULT_MODEL AICODING_LLM_MODE AICODING_EMBEDDING_MODEL AICODING_RERANK_MODEL
  AICODING_EMBEDDING_DIM AICODING_RERANK_ENABLED AICODING_VERIFY_MODE AICODING_MODEL_CONTEXT_WINDOW
  AICODING_L4_CALLBACK_URL AICODING_L5_URL AICODING_OPS_URL
)

if [ "${AICODING_DEV_LOCAL:-0}" = "1" ]; then
  # dev-local 形态：业务配置全部由 Nacos(group aicoding-local) 下发，不在此写死默认值
  export AICODING_NACOS_SERVER="${AICODING_NACOS_SERVER:-http://127.0.0.1:8848}"
  export AICODING_NACOS_GROUP="${AICODING_NACOS_GROUP:-aicoding-local}"
  # dev-local 需要让容器内 Prometheus/Nacos 健康检查可达（宿主机桥接 IP 或 0.0.0.0 监听）
  export AICODING_OPS_HOST="${AICODING_OPS_HOST:-0.0.0.0}"
  # L0 不接 Nacos（只读 env）：dev-local 也统一写 PG Trace，与微服务形态同路径
  export AICODING_TRACE_BACKEND="${AICODING_TRACE_BACKEND:-db}"
  export AICODING_HOST="${AICODING_HOST:-0.0.0.0}"
  export PROMTAIL_CONFIG="${PROMTAIL_CONFIG:-promtail-local.yml}"
  for _k in "${NACOS_MANAGED_KEYS[@]}"; do unset "$_k" || true; done
else
  # standalone 形态：不接平台横切服务，本地进程使用本机默认地址与 JSONL Trace 兜底
  export AICODING_TRACE_BACKEND="${AICODING_TRACE_BACKEND:-file}"
  export AICODING_L1_DATABASE_URL="${AICODING_L1_DATABASE_URL:-postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:55432/${POSTGRES_DB}}"
  export AICODING_L1_DB_SCHEMA="${AICODING_L1_DB_SCHEMA:-l1}"
  export AICODING_L2_DATABASE_URL="${AICODING_L2_DATABASE_URL:-postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:55432/${POSTGRES_DB}}"
  export AICODING_L2_DB_SCHEMA="${AICODING_L2_DB_SCHEMA:-l2}"
  export AICODING_L3_DATABASE_URL="${AICODING_L3_DATABASE_URL:-postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:55432/${POSTGRES_DB}}"
  export AICODING_L3_DB_SCHEMA="${AICODING_L3_DB_SCHEMA:-l3}"
  export AICODING_L4_DATABASE_URL="${AICODING_L4_DATABASE_URL:-postgresql+asyncpg://${POSTGRES_USER}:${POSTGRES_PASSWORD}@127.0.0.1:55432/${POSTGRES_DB}}"
  export AICODING_L4_DB_SCHEMA="${AICODING_L4_DB_SCHEMA:-l4}"
  export AICODING_REDIS_URL="${AICODING_REDIS_URL:-redis://:${REDIS_PASSWORD}@127.0.0.1:6379/0}"
  export AICODING_RABBITMQ_URL="${AICODING_RABBITMQ_URL:-amqp://${RABBITMQ_USER}:${RABBITMQ_PASSWORD}@127.0.0.1:5672/}"
  export AICODING_GATEWAY_URL="${AICODING_GATEWAY_URL:-http://127.0.0.1:8100/v1}"
  export AICODING_AGENT_URL="${AICODING_AGENT_URL:-http://127.0.0.1:8200}"
  export AICODING_WORKFLOW_URL="${AICODING_WORKFLOW_URL:-http://127.0.0.1:8300}"
  export AICODING_L5_URL="${AICODING_L5_URL:-http://127.0.0.1:8500}"
  export AICODING_OPS_URL="${AICODING_OPS_URL:-http://127.0.0.1:8090}"
  export AICODING_DEFAULT_MODEL="${AICODING_DEFAULT_MODEL:-qwen3-0.6b}"
  export AICODING_LLM_MODE="${AICODING_LLM_MODE:-l1}"
  export AICODING_EMBEDDING_MODEL="${AICODING_EMBEDDING_MODEL:-${AICODING_DEFAULT_MODEL}-embedding}"
  export AICODING_RERANK_MODEL="${AICODING_RERANK_MODEL:-${AICODING_DEFAULT_MODEL}-rerank}"
  export AICODING_EMBEDDING_DIM="${AICODING_EMBEDDING_DIM:-1024}"
  export AICODING_RERANK_ENABLED="${AICODING_RERANK_ENABLED:-true}"
  export AICODING_VERIFY_MODE="${AICODING_VERIFY_MODE:-nli}"
  export AICODING_MODEL_CONTEXT_WINDOW="${AICODING_MODEL_CONTEXT_WINDOW:-12288}"
fi
export AICODING_ADMIN_TOKEN="${AICODING_ADMIN_TOKEN:-${AICODING_L1_ADMIN_TOKEN:-local-l1-admin-token}}"
export AICODING_L0_URL="${AICODING_L0_URL:-http://127.0.0.1:8000/v1}"

healthy() { curl -fsS -m 2 "$1/healthz" >/dev/null 2>&1; }

wait_health() {
  local name="$1" url="$2" tries="${3:-60}"
  for _ in $(seq 1 "$tries"); do
    if healthy "$url"; then echo "  $name up"; return 0; fi
    sleep 1
  done
  echo "  $name FAILED to start, see $LOG_DIR" >&2
  return 1
}

start_layer() {
  local name="$1" port="$2" dir="$3"; shift 3
  if healthy "http://127.0.0.1:$port"; then
    echo "  $name (:${port}) already up"
    return 0
  fi
  ( cd "$ROOT/$dir" && exec nohup "$@" ) >"$LOG_DIR/${name}.log" 2>&1 &
  echo $! >"$PID_DIR/${name}.pid"
}

if [ "${AICODING_DEV_LOCAL:-0}" = "1" ]; then
  echo "==> 启动完整共享基础设施（dev-local：全部中间件 + 迁移 + Nacos 本地配置）"
  "$ROOT/scripts/infra-up.sh"
else
  echo "==> 启动最小共享基础设施（PostgreSQL/pgvector + Redis + RabbitMQ + Flyway）"
  "$ROOT/scripts/infra-up.sh" --minimal
fi

BIND_HOST="${AICODING_BIND_HOST:-127.0.0.1}"
if [ "${AICODING_DEV_LOCAL:-0}" = "1" ]; then
  BIND_HOST="${AICODING_BIND_HOST:-0.0.0.0}"
fi
echo "==> 启动 L0–L5（trace_dir=$AICODING_TRACE_DIR bind=$BIND_HOST）"

# L0 推理引擎（模型加载较慢，先起）
start_layer l0 8000 L0-inference-engine \
  .venv/bin/python cli.py serve --host "$BIND_HOST" --port 8000 --model models/Qwen3-0.6B
# L1 模型网关默认不启用任何后端（可脱离 L0 独立启动）；
# 本一键脚本拉起 L0，因此显式把 l0-local 渠道写入 L1 数据库并启用
if [ ! -f "$ROOT/L1-model-gateway/gateway.toml" ]; then
  cp "$ROOT/L1-model-gateway/docs/config.example.toml" "$ROOT/L1-model-gateway/gateway.toml"
  echo "  已生成 L1 gateway.toml（默认无启用后端，由本脚本按需启用）"
fi
export AICODING_GATEWAY_CONFIG="${AICODING_GATEWAY_CONFIG:-$ROOT/L1-model-gateway/gateway.toml}"

# 首次运行的 L1 初始 Key：优先 env；否则复用/生成持久化在 .run/gateway_key（由 L1 首次启动写入 DB）
if [ -z "${AICODING_GATEWAY_KEY:-}" ]; then
  if [ -s "$RUN_DIR/gateway_key" ]; then
    AICODING_GATEWAY_KEY="$(cat "$RUN_DIR/gateway_key")"
  else
    AICODING_GATEWAY_KEY="sk-aic-$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
    printf '%s' "$AICODING_GATEWAY_KEY" >"$RUN_DIR/gateway_key"
    chmod 600 "$RUN_DIR/gateway_key"
  fi
  export AICODING_GATEWAY_KEY
fi

# 首次运行初始化 L1 初始后端（仅 l1.backends 为空时执行，后续不覆盖管理面修改）
BACKEND_CNT="$(docker exec aicoding-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT COUNT(*) FROM l1.backends" 2>/dev/null | tr -d ' \r\n' || true)"
if [ "${BACKEND_CNT:-0}" = "0" ]; then
# dev-local：模型名/上下文窗口从 Nacos l4.yaml 读取（配置单一来源）；standalone：读本地 env/默认
L0_BACKEND_JSON="$RUN_DIR/l0_backend.json"
"$ROOT/L3-workflow-orchestration/.venv/bin/python" - "$L0_BACKEND_JSON" "$ROOT" "${AICODING_DEV_LOCAL:-0}" "${AICODING_L0_URL}" <<'PY'
import json, os, sys
out_path, root, dev_local, l0_url = sys.argv[1:5]
if dev_local == "1":
    sys.path.insert(0, root)
    from platform_bridge import nacos_config
    flat = nacos_config.load("l4-app")
    chat = str(flat.get("aicoding.default-model") or "qwen3-0.6b")
    embed = str(flat.get("aicoding.retrieval.embedding-model") or f"{chat}-embedding")
    rerank = str(flat.get("aicoding.rerank.model") or f"{chat}-rerank")
    ctx = int(float(flat.get("aicoding.context.model-context-window") or 0) or 12288)
else:
    chat = os.environ.get("AICODING_DEFAULT_MODEL", "qwen3-0.6b")
    embed = os.environ.get("AICODING_EMBEDDING_MODEL", f"{chat}-embedding")
    rerank = os.environ.get("AICODING_RERANK_MODEL", f"{chat}-rerank")
    ctx = int(os.environ.get("AICODING_MODEL_CONTEXT_WINDOW", "12288"))
max_out = int(os.environ.get("AICODING_MODEL_MAX_OUTPUT_TOKENS", "12288"))
json.dump([{
    "name": "l0-local", "type": "l0",
    "base_url": l0_url,
    "api_key_env": "", "models": [chat, embed, rerank],
    "model_types": {chat: "chat", embed: "embedding", rerank: "rerank"},
    "priority": 10, "weight": 1, "timeout_s": 120.0,
    "price_input_per_1m_usd": 0.0, "price_output_per_1m_usd": 0.0,
    "context_window": ctx, "max_output_tokens": max_out,
    "enabled": True,
}], open(out_path, "w", encoding="utf-8"), ensure_ascii=False)
PY
( cd "$ROOT/L1-model-gateway" && .venv/bin/python -m gateway backends set "$L0_BACKEND_JSON" ) >/dev/null
echo "  L1 初始后端已写入（first_run=true）"
else
  echo "  L1 初始后端已存在（$BACKEND_CNT），跳过首次初始化"
fi
start_layer l1 8100 L1-model-gateway \
  .venv/bin/python -m gateway serve --host "$BIND_HOST"
wait_health L1 http://127.0.0.1:8100 30

# L2 首次运行需要 agent.toml（示例配置已启用 calc MCP Server）
if [ ! -f "$ROOT/L2-agent-runtime/agent.toml" ]; then
  cp "$ROOT/L2-agent-runtime/docs/config.example.toml" "$ROOT/L2-agent-runtime/agent.toml"
  echo "  已生成 L2 agent.toml（含 calc MCP Server）"
fi

start_layer l2 8200 L2-agent-runtime \
  .venv/bin/agent serve --host "$BIND_HOST" --port 8200
start_layer l3 8300 L3-workflow-orchestration \
  .venv/bin/python -m workflow_engine serve --host "$BIND_HOST"
start_layer l4 8400 L4-application-knowledge \
  .venv/bin/python -m app_server
# L5 评测飞轮轻量报表服务（:8500）
start_layer l5 8500 L5-eval-flywheel \
  .venv/bin/eval serve --host "$BIND_HOST" --port 8500
# 根目录轻量运维代理（:8090，供管理后台触发 smoke/查看状态）
start_layer ops 8090 ops \
  env AICODING_OPS_HOST="${AICODING_OPS_HOST:-$BIND_HOST}" python3 proxy.py

wait_health L2 http://127.0.0.1:8200 30
wait_health L3 http://127.0.0.1:8300 30
wait_health L4 http://127.0.0.1:8400 30
wait_health L5 http://127.0.0.1:8500 30
wait_health ops http://127.0.0.1:8090 15
wait_health L0 http://127.0.0.1:8000 90

# L0 /healthz 可能早于模型加载完成就绪，做一次 1-token 预热请求确认模型可用
for _ in $(seq 1 90); do
  if curl -fsS -m 30 http://127.0.0.1:8000/v1/chat/completions \
      -H 'Content-Type: application/json' \
      -d '{"model":"qwen3-0.6b","messages":[{"role":"user","content":"/no_think hi"}],"max_tokens":1}' \
      >/dev/null 2>&1; then
    echo "  L0 model ready"
    break
  fi
  sleep 1
done

# 导出给后续终端/VS Code tasks：dev-local 仅写引导与密钥（业务配置由 Nacos 提供，避免 env 遮住 Nacos）
ENV_FILE_KEYS=(
  AICODING_TRACE_DIR AICODING_GATEWAY_CONFIG AICODING_GATEWAY_KEY
  AICODING_NACOS_SERVER AICODING_NACOS_GROUP AICODING_TRACE_BACKEND
  AICODING_L1_ADMIN_TOKEN AICODING_JWT_SECRET AICODING_AUTH_ISSUER
  AICODING_INIT_ADMIN_USER AICODING_INIT_ADMIN_PASSWORD AICODING_INIT_ADMIN_TENANT
  AICODING_CORS_STANDALONE AICODING_ADMIN_TOKEN
  POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB
  REDIS_PASSWORD RABBITMQ_USER RABBITMQ_PASSWORD
  SEAWEEDFS_S3_KEY SEAWEEDFS_S3_SECRET
)
if [ "${AICODING_DEV_LOCAL:-0}" != "1" ]; then
  ENV_FILE_KEYS+=(
    AICODING_L1_DATABASE_URL AICODING_L1_DB_SCHEMA
    AICODING_L2_DATABASE_URL AICODING_L2_DB_SCHEMA
    AICODING_L3_DATABASE_URL AICODING_L3_DB_SCHEMA
    AICODING_L4_DATABASE_URL AICODING_L4_DB_SCHEMA
    AICODING_REDIS_URL AICODING_RABBITMQ_URL
    AICODING_GATEWAY_URL AICODING_AGENT_URL AICODING_WORKFLOW_URL
    AICODING_L5_URL AICODING_OPS_URL AICODING_L0_URL
    AICODING_DEFAULT_MODEL AICODING_EMBEDDING_MODEL AICODING_RERANK_MODEL
    AICODING_EMBEDDING_DIM AICODING_RERANK_ENABLED AICODING_VERIFY_MODE
    AICODING_MODEL_CONTEXT_WINDOW
  )
fi
: >"$RUN_DIR/env.sh"
: >"$RUN_DIR/env"
for _key in "${ENV_FILE_KEYS[@]}"; do
  _val="${!_key:-}"
  [ -n "$_val" ] || continue
  _esc="$(printf '%q' "$_val")"
  echo "export ${_key}=${_esc}" >>"$RUN_DIR/env.sh"
  echo "${_key}=${_val}" >>"$RUN_DIR/env"
done
echo "✅ L0–L5 与 ops 代理已就绪（环境变量已写入 $RUN_DIR/env.sh 与 $RUN_DIR/env）"
