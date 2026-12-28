#!/usr/bin/env bash
# 一键拉起 L0–L4（本地联调 / 冒烟用），共享同一个 AICODING_TRACE_DIR。
#
# 用法：
#   ./scripts/up.sh                 # 默认 trace 目录：<repo>/traces
#   AICODING_GATEWAY_KEY=sk-aic-... ./scripts/up.sh
#
# 说明：
#   - 未设置 AICODING_GATEWAY_KEY 时，会在 L1 起来后自动签发一个本地 Key；
#   - 已在健康运行的服务会被跳过（不重复启动）；
#   - 停止服务：./scripts/down.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
PID_DIR="$RUN_DIR/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

export AICODING_TRACE_DIR="${AICODING_TRACE_DIR:-$ROOT/traces}"
if [ "${AICODING_DEV_LOCAL:-0}" = "1" ]; then
  # dev-local 形态：后端开关/存储路径由 Nacos(group aicoding-local) 下发，不在此写死
  export AICODING_NACOS_SERVER="${AICODING_NACOS_SERVER:-http://127.0.0.1:8848}"
  export AICODING_NACOS_GROUP="${AICODING_NACOS_GROUP:-aicoding-local}"
  # dev-local 需要让容器内 Prometheus/Nacos 健康检查可达（宿主机桥接 IP 或 0.0.0.0 监听）
  export AICODING_OPS_HOST="${AICODING_OPS_HOST:-0.0.0.0}"
  export AICODING_HOST="${AICODING_HOST:-0.0.0.0}"
  export PROMTAIL_CONFIG="${PROMTAIL_CONFIG:-promtail-local.yml}"
else
  # standalone 形态：不接平台横切服务，JSONL trace 兜底
  export AICODING_TRACE_BACKEND="${AICODING_TRACE_BACKEND:-file}"
fi
export AICODING_L1_DATABASE_URL="${AICODING_L1_DATABASE_URL:-postgresql://${POSTGRES_USER:-aicoding}:${POSTGRES_PASSWORD:-aicoding}@127.0.0.1:55432/${POSTGRES_DB:-aicoding}}"
export AICODING_L1_DB_SCHEMA="${AICODING_L1_DB_SCHEMA:-l1}"
export AICODING_L2_DATABASE_URL="${AICODING_L2_DATABASE_URL:-postgresql://${POSTGRES_USER:-aicoding}:${POSTGRES_PASSWORD:-aicoding}@127.0.0.1:55432/${POSTGRES_DB:-aicoding}}"
export AICODING_L2_DB_SCHEMA="${AICODING_L2_DB_SCHEMA:-l2}"
export AICODING_L3_DATABASE_URL="${AICODING_L3_DATABASE_URL:-postgresql://${POSTGRES_USER:-aicoding}:${POSTGRES_PASSWORD:-aicoding}@127.0.0.1:55432/${POSTGRES_DB:-aicoding}}"
export AICODING_L3_DB_SCHEMA="${AICODING_L3_DB_SCHEMA:-l3}"
export AICODING_L4_DATABASE_URL="${AICODING_L4_DATABASE_URL:-postgresql+asyncpg://${POSTGRES_USER:-aicoding}:${POSTGRES_PASSWORD:-aicoding}@127.0.0.1:55432/${POSTGRES_DB:-aicoding}}"
export AICODING_L4_DB_SCHEMA="${AICODING_L4_DB_SCHEMA:-l4}"
export AICODING_REDIS_URL="${AICODING_REDIS_URL:-redis://:${REDIS_PASSWORD:-aicoding-redis}@127.0.0.1:6379/0}"
export AICODING_RABBITMQ_URL="${AICODING_RABBITMQ_URL:-amqp://${RABBITMQ_USER:-aicoding}:${RABBITMQ_PASSWORD:-aicoding}@127.0.0.1:5672/}"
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

export AICODING_ADMIN_TOKEN="${AICODING_ADMIN_TOKEN:-}"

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
echo "==> 启动 L0–L4（trace_dir=$AICODING_TRACE_DIR bind=$BIND_HOST）"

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
# seed_backends 已有同名记录时保留数据库值，因此通过 CLI 显式替换以应用 AICODING_L0_URL
L0_BACKEND_JSON="$RUN_DIR/l0_backend.json"
python3 -c '
import json, os, sys
chat = os.environ.get("AICODING_DEFAULT_MODEL", "qwen3-0.6b")
embed = os.environ.get("AICODING_EMBEDDING_MODEL", f"{chat}-embedding")
rerank = os.environ.get("AICODING_RERANK_MODEL", f"{chat}-rerank")
json.dump([{
    "name": "l0-local", "type": "l0",
    "base_url": os.environ["AICODING_L0_URL"],
    "api_key_env": "", "models": [chat, embed, rerank],
    "model_types": {chat: "chat", embed: "embedding", rerank: "rerank"},
    "priority": 10, "weight": 1, "timeout_s": 120.0,
    "price_input_per_1m_usd": 0.0, "price_output_per_1m_usd": 0.0,
    "context_window": int(os.environ.get("AICODING_MODEL_CONTEXT_WINDOW", "12288")),
    "max_output_tokens": int(os.environ.get("AICODING_MODEL_MAX_OUTPUT_TOKENS", "12288")),
    "enabled": True,
}], open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
' "$L0_BACKEND_JSON"
( cd "$ROOT/L1-model-gateway" && .venv/bin/python -m gateway backends set "$L0_BACKEND_JSON" ) >/dev/null
start_layer l1 8100 L1-model-gateway \
  .venv/bin/python -m gateway serve --host "$BIND_HOST"
wait_health L1 http://127.0.0.1:8100 30

# 首次联调没有 Key 时，自动用 L1 CLI 签发一个本地 Key
if [ -z "${AICODING_GATEWAY_KEY:-}" ]; then
  echo "==> AICODING_GATEWAY_KEY 未设置，自动签发本地 Key"
  AICODING_GATEWAY_KEY="$(
    cd "$ROOT/L1-model-gateway" && .venv/bin/python -m gateway keys create --tenant local --name smoke 2>/dev/null \
      | python3 -c "import json,sys; print(json.load(sys.stdin)['key'])"
  )"
  export AICODING_GATEWAY_KEY
  echo "  key=${AICODING_GATEWAY_KEY:0:14}...（本次进程与会话有效，可 export 复用）"
fi
echo "$AICODING_GATEWAY_KEY" >"$RUN_DIR/gateway_key"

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

cat >"$RUN_DIR/env.sh" <<EOF
export AICODING_TRACE_DIR='$AICODING_TRACE_DIR'
export AICODING_GATEWAY_URL='$AICODING_GATEWAY_URL'
export AICODING_GATEWAY_KEY='$AICODING_GATEWAY_KEY'
export AICODING_AGENT_URL='$AICODING_AGENT_URL'
export AICODING_WORKFLOW_URL='$AICODING_WORKFLOW_URL'
export AICODING_L5_URL='$AICODING_L5_URL'
export AICODING_OPS_URL='$AICODING_OPS_URL'
export AICODING_DEFAULT_MODEL='$AICODING_DEFAULT_MODEL'
export AICODING_L1_DATABASE_URL='$AICODING_L1_DATABASE_URL'
export AICODING_L1_DB_SCHEMA='$AICODING_L1_DB_SCHEMA'
export AICODING_L2_DATABASE_URL='$AICODING_L2_DATABASE_URL'
export AICODING_L2_DB_SCHEMA='$AICODING_L2_DB_SCHEMA'
export AICODING_L3_DATABASE_URL='$AICODING_L3_DATABASE_URL'
export AICODING_L3_DB_SCHEMA='$AICODING_L3_DB_SCHEMA'
export AICODING_L4_DATABASE_URL='$AICODING_L4_DATABASE_URL'
export AICODING_L4_DB_SCHEMA='$AICODING_L4_DB_SCHEMA'
export AICODING_REDIS_URL='$AICODING_REDIS_URL'
export AICODING_NACOS_SERVER='${AICODING_NACOS_SERVER:-}'
export AICODING_NACOS_GROUP='${AICODING_NACOS_GROUP:-}'
export AICODING_RABBITMQ_URL='$AICODING_RABBITMQ_URL'
export AICODING_EMBEDDING_MODEL='${AICODING_EMBEDDING_MODEL:-${AICODING_DEFAULT_MODEL}-embedding}'
export AICODING_RERANK_MODEL='${AICODING_RERANK_MODEL:-${AICODING_DEFAULT_MODEL}-rerank}'
export AICODING_EMBEDDING_DIM='${AICODING_EMBEDDING_DIM:-1024}'
export AICODING_RERANK_ENABLED='${AICODING_RERANK_ENABLED:-true}'
export AICODING_VERIFY_MODE='${AICODING_VERIFY_MODE:-nli}'
export AICODING_MODEL_CONTEXT_WINDOW='${AICODING_MODEL_CONTEXT_WINDOW:-12288}'
EOF
if [ -n "${AICODING_TRACE_BACKEND:-}" ]; then
  echo "export AICODING_TRACE_BACKEND='$AICODING_TRACE_BACKEND'" >>"$RUN_DIR/env.sh"
  echo "AICODING_TRACE_BACKEND=$AICODING_TRACE_BACKEND" >>"$RUN_DIR/env"
fi
# 同时写一份 dotenv 形式（供 VS Code envFile / 其他工具读取）
cat >"$RUN_DIR/env" <<EOF
AICODING_TRACE_DIR=$AICODING_TRACE_DIR
AICODING_GATEWAY_URL=$AICODING_GATEWAY_URL
AICODING_GATEWAY_KEY=$AICODING_GATEWAY_KEY
AICODING_AGENT_URL=$AICODING_AGENT_URL
AICODING_WORKFLOW_URL=$AICODING_WORKFLOW_URL
AICODING_L5_URL=$AICODING_L5_URL
AICODING_OPS_URL=$AICODING_OPS_URL
AICODING_DEFAULT_MODEL=$AICODING_DEFAULT_MODEL
AICODING_L1_DATABASE_URL=$AICODING_L1_DATABASE_URL
AICODING_L1_DB_SCHEMA=$AICODING_L1_DB_SCHEMA
AICODING_L2_DATABASE_URL=$AICODING_L2_DATABASE_URL
AICODING_L2_DB_SCHEMA=$AICODING_L2_DB_SCHEMA
AICODING_L3_DATABASE_URL=$AICODING_L3_DATABASE_URL
AICODING_L3_DB_SCHEMA=$AICODING_L3_DB_SCHEMA
AICODING_L4_DATABASE_URL=$AICODING_L4_DATABASE_URL
AICODING_L4_DB_SCHEMA=$AICODING_L4_DB_SCHEMA
AICODING_REDIS_URL=$AICODING_REDIS_URL
AICODING_NACOS_SERVER=${AICODING_NACOS_SERVER:-}
AICODING_NACOS_GROUP=${AICODING_NACOS_GROUP:-}
AICODING_RABBITMQ_URL=$AICODING_RABBITMQ_URL
AICODING_EMBEDDING_MODEL=${AICODING_EMBEDDING_MODEL:-${AICODING_DEFAULT_MODEL}-embedding}
AICODING_RERANK_MODEL=${AICODING_RERANK_MODEL:-${AICODING_DEFAULT_MODEL}-rerank}
AICODING_EMBEDDING_DIM=${AICODING_EMBEDDING_DIM:-1024}
AICODING_RERANK_ENABLED=${AICODING_RERANK_ENABLED:-true}
AICODING_VERIFY_MODE=${AICODING_VERIFY_MODE:-nli}
AICODING_MODEL_CONTEXT_WINDOW=${AICODING_MODEL_CONTEXT_WINDOW:-12288}
EOF
echo "✅ L0–L5 与 ops 代理已就绪（环境变量已写入 $RUN_DIR/env.sh 与 $RUN_DIR/env）"
