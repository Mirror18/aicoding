#!/usr/bin/env bash
# 生成 Prometheus file_sd 目标：
#   ./scripts/gen-prometheus-targets.sh compose   # 全容器形态：平台/业务服务用 compose 服务名
#   ./scripts/gen-prometheus-targets.sh local     # dev-local 形态：应用在宿主机进程，用 host.docker.internal
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:-compose}"
OUT_DIR="$ROOT/.run/prometheus/targets"
mkdir -p "$OUT_DIR"

python3 - "$MODE" "$OUT_DIR" <<'PY'
import json, sys
from pathlib import Path

mode, out_dir = sys.argv[1], Path(sys.argv[2])
host = "host.docker.internal" if mode == "local" else None

platform = [
    ("api-gateway", 8088),
    ("auth-service", 8180),
    ("trace-service", 8600),
    ("storage-service", 8650),
    ("audit-service", 8660),
]
python_layers = [
    ("l0-inference", 8000),
    ("l1-gateway", 8100),
    ("l2-agent", 8200),
    ("l3-workflow", 8300),
    ("l4-app", 8400),
    ("l5-eval", 8500),
]

def targets(items):
    out = []
    local_gateway_port = int(__import__("os").environ.get("AICODING_LOCAL_GATEWAY_PORT", "18088"))
    for name, port in items:
        if mode == "local":
            if name == "api-gateway":
                port = local_gateway_port
            out.append(f"{host}:{port}")
        else:
            if name == "l0-inference":
                continue  # compose 不部署 L0
            out.append(f"{name}:{port}")
    return [{"targets": out, "labels": {"env": mode}}]

(out_dir / "platform.json").write_text(
    json.dumps(targets(platform), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
(out_dir / "python.json").write_text(
    json.dumps(targets(python_layers), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print(f"prometheus targets -> {out_dir} (mode={mode})")
PY
