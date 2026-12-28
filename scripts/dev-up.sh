#!/usr/bin/env bash
# dev-local 形态一键启动：全部中间件 Docker + 应用全部本地进程（Java 平台服务 + L0–L5 + ops）。
#   - Nacos 配置组：aicoding-local（端点 127.0.0.1，由 deploy/nacos/import.sh --local 生成导入）
#   - 与 compose 形态走同一条功能路径（trace=db / storage=service / audit=on / metrics / logs），仅地址不同
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -f "$ROOT/scripts/load-env.sh" ] && source "$ROOT/scripts/load-env.sh"
LOG_DIR="$ROOT/.run/logs"
PID_DIR="$ROOT/.run/pids"
mkdir -p "$LOG_DIR" "$PID_DIR"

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
export AICODING_TEST_ADMIN_USER="${AICODING_TEST_ADMIN_USER:-admin}"
export AICODING_TEST_ADMIN_PASSWORD="${AICODING_TEST_ADMIN_PASSWORD:-admin123456}"
export AICODING_ENV="${AICODING_ENV:-dev}"
export AICODING_DEV_LOCAL=1
export AICODING_NACOS_SERVER="${AICODING_NACOS_SERVER:-http://127.0.0.1:8848}"
export AICODING_NACOS_GROUP="${AICODING_NACOS_GROUP:-aicoding-local}"

# 1) 基础设施全量 + 迁移 + 导入 Nacos 本地组 + L0–L5/ops 本地进程
"$ROOT/scripts/up.sh"

# 2) Java 平台服务本地进程（优先使用已构建 jar；缺失时先 mvn package）
export POSTGRES_HOST=127.0.0.1
export POSTGRES_PORT=55432
export REDIS_HOST=127.0.0.1
export REDIS_PORT=6379
export NACOS_SERVER=127.0.0.1:8848
export NACOS_ENABLED=true
export SPRING_CLOUD_NACOS_DISCOVERY_ENABLED=true
export SPRING_CLOUD_NACOS_DISCOVERY_SERVER_ADDR=127.0.0.1:8848
export SPRING_CLOUD_NACOS_CONFIG_SERVER_ADDR=127.0.0.1:8848
export AUTH_ENABLED="${AUTH_ENABLED:-true}"
# 本地网关端口（默认 18088，与 admin 的 VITE_GATEWAY_URL 默认一致；避免占用常用 8088）
export AICODING_LOCAL_GATEWAY_PORT="${AICODING_LOCAL_GATEWAY_PORT:-18088}"
export AICODING_AUTH_ISSUER="${AICODING_AUTH_ISSUER:-http://127.0.0.1:${AICODING_LOCAL_GATEWAY_PORT}/auth}"
export AICODING_OPS_URI="${AICODING_OPS_URI:-http://127.0.0.1:8090}"
export AICODING_TRACE_DIR="$ROOT/traces"
export AICODING_S3_ENDPOINT="${AICODING_S3_ENDPOINT:-http://127.0.0.1:8333}"
export AICODING_S3_BUCKET="${AICODING_S3_BUCKET:-aicoding}"
export AICODING_S3_KEY="${AICODING_S3_KEY:-$SEAWEEDFS_S3_KEY}"
export AICODING_S3_SECRET="${AICODING_S3_SECRET:-$SEAWEEDFS_S3_SECRET}"
export AICODING_S3_PUBLIC_ENDPOINT="${AICODING_S3_PUBLIC_ENDPOINT:-http://127.0.0.1:8333}"
export AICODING_CORS_STANDALONE=true
export SPRING_PROFILES_ACTIVE=cloud
# 宿主机在 docker 网络里的网关 IP：Nacos 容器健康检查与本地网关都可达
DOCKER_GATEWAY_IP="$(docker network inspect aicoding_default -f '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || true)"
[ -n "$DOCKER_GATEWAY_IP" ] || DOCKER_GATEWAY_IP="127.0.0.1"
export AICODING_LOCAL_REGISTER_IP="$DOCKER_GATEWAY_IP"
export SPRING_CLOUD_NACOS_DISCOVERY_IP="$DOCKER_GATEWAY_IP"

JARS_MISSING=0
for svc in api-gateway auth-service trace-service storage-service audit-service; do
  [ -f "$ROOT/platform-services/$svc/target/$svc-0.1.0.jar" ] || JARS_MISSING=1
done
if [ "$JARS_MISSING" = "1" ]; then
  echo "==> 构建平台服务 jar"
  ( cd "$ROOT/platform-services" && mvn -q -DskipTests package )
fi

health_up() { curl -fsS -m 2 "$1" >/dev/null 2>&1; }

start_java() {
  local svc="$1" port="$2" health_path="$3"
  local url="http://127.0.0.1:${port}${health_path}"
  if health_up "$url"; then echo "  $svc (:${port}) already up"; return 0; fi
  if [ "$svc" = "api-gateway" ]; then
    ( cd "$ROOT" && SERVER_PORT="$port" exec nohup java -jar "$ROOT/platform-services/$svc/target/$svc-0.1.0.jar" ) \
      >"$LOG_DIR/$svc.log" 2>&1 &
  else
    ( cd "$ROOT" && exec nohup java -jar "$ROOT/platform-services/$svc/target/$svc-0.1.0.jar" ) \
      >"$LOG_DIR/$svc.log" 2>&1 &
  fi
  echo $! >"$PID_DIR/$svc.pid"
  for _ in $(seq 1 90); do
    if health_up "$url"; then echo "  $svc up"; return 0; fi
    sleep 1
  done
  echo "  $svc 启动失败，见 $LOG_DIR/$svc.log" >&2
  return 1
}

echo "==> 启动平台 Java 服务（本地进程，Nacos 服务发现）"
start_java auth-service 8180 /healthz
start_java trace-service 8600 /api/healthz
start_java storage-service 8650 /api/storage/healthz
start_java audit-service 8660 /api/audit/healthz
start_java api-gateway "$AICODING_LOCAL_GATEWAY_PORT" /actuator/health

echo "==> 注册 Python 层实例（127.0.0.1）到 Nacos"
"$ROOT/scripts/nacos-register.sh" --local

# 3) 导出环境供后续终端/调试使用
cat >"$ROOT/.run/env-dev.sh" <<EOF
export POSTGRES_USER='$POSTGRES_USER'
export POSTGRES_PASSWORD='$POSTGRES_PASSWORD'
export REDIS_PASSWORD='$REDIS_PASSWORD'
export RABBITMQ_USER='$RABBITMQ_USER'
export RABBITMQ_PASSWORD='$RABBITMQ_PASSWORD'
export SEAWEEDFS_S3_KEY='$SEAWEEDFS_S3_KEY'
export SEAWEEDFS_S3_SECRET='$SEAWEEDFS_S3_SECRET'
export AICODING_NACOS_SERVER='$AICODING_NACOS_SERVER'
export AICODING_NACOS_GROUP='$AICODING_NACOS_GROUP'
export AICODING_JWT_SECRET='$AICODING_JWT_SECRET'
export AICODING_TRACE_DIR='$AICODING_TRACE_DIR'
EOF
echo "✅ dev-local 就绪："
echo "  网关       http://127.0.0.1:${AICODING_LOCAL_GATEWAY_PORT}"
echo "  Auth       http://127.0.0.1:8180"
echo "  Trace      http://127.0.0.1:8600"
echo "  Storage    http://127.0.0.1:8650"
echo "  Audit      http://127.0.0.1:8660"
echo "  Prometheus http://127.0.0.1:9090"
echo "  Grafana    http://127.0.0.1:3000 (admin/aicoding)"
echo "  Loki       http://127.0.0.1:3100"
echo "  Nacos      http://127.0.0.1:8858 (nacos/nacos)"
echo "  日志：.run/logs/   环境：.run/env-dev.sh"
