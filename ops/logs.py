"""ops 日志查询：Loki 优先，失败回退 .run/logs 文件 tail。"""

from __future__ import annotations

import json
import logging
import os
import re
import time
import urllib.request
from urllib.parse import urlencode
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[1]
RUN_DIR = ROOT / ".run"
LOG_DIR = RUN_DIR / "logs"
PID_DIR = RUN_DIR / "pids"
LOKI_URL = os.environ.get("AICODING_OPS_LOKI_URL", "http://127.0.0.1:3100").rstrip("/")
LOKI_JOB = os.environ.get("AICODING_OPS_LOKI_JOB", "aicoding")

# layer key → Loki service 标签（与 platform_bridge.log_config / logback-spring.xml 的 service 字段一致）
LAYER_SERVICE = {
    "l0": "l0-inference",
    "l1": "l1-gateway",
    "l2": "l2-agent",
    "l3": "l3-workflow",
    "l4": "l4-app",
    "l5": "l5-eval",
    "api-gateway": "api-gateway",
    "auth-service": "auth-service",
    "trace-service": "trace-service",
    "storage-service": "storage-service",
    "audit-service": "audit-service",
}


def _tail_file(path: Path, lines: int = 20) -> list[str]:
    if not path.is_file():
        return []
    try:
        content = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return content[-max(1, min(lines, 500)):]


def _query_loki(query: str, limit: int, timeout: float) -> list[str]:
    now_ns = time.time_ns()
    params = urlencode({
        "query": query,
        "limit": limit,
        "direction": "backward",
        "start": now_ns - 3600 * 10**9,
        "end": now_ns,
    })
    req = urllib.request.Request(f"{LOKI_URL}/loki/api/v1/query_range?{params}", method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("status") != "success":
        return []
    rows: list[tuple[int, str]] = []
    for stream in payload.get("data", {}).get("result", []):
        for ts, line in stream.get("values", []):
            try:
                rows.append((int(ts), str(line)))
            except (TypeError, ValueError):
                rows.append((0, str(line)))
    rows.sort(key=lambda item: item[0])
    return [line for _, line in rows[-limit:]]


def _loki_lines(layer: str, lines: int = 40, *, timeout: float = 1.5) -> list[str]:
    """走 Loki 官方 HTTP API 查询指定层/服务日志（优先 service 标签，回退本地文件名标签）。"""
    service = LAYER_SERVICE.get(layer, layer)
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", service):
        return []
    limit = max(1, min(lines, 500))
    rows = _query_loki(f'{{job="{LOKI_JOB}",service="{service}"}}', limit, timeout)
    if rows:
        return rows
    if re.fullmatch(r"[A-Za-z0-9_.-]+", layer):
        return _query_loki(
            f'{{job="{LOKI_JOB}",filename=~".*/{re.escape(layer)}[.]log"}}', limit, timeout
        )
    return []


def _logs_for_layer(layer: str, lines: int = 40) -> dict[str, Any]:
    """优先取 Loki 日志；Loki 不可用/无命中时回退本地文件（standalone 形态）。"""
    try:
        loki_lines = _loki_lines(layer, lines)
        if loki_lines:
            return {"source": "loki", "lines": loki_lines}
    except Exception as exc:  # noqa: BLE001 - 显式降级到文件
        logger.warning("Loki 查询失败 layer=%s error=%s，回退文件 tail", layer, exc)
    path = LOG_DIR / f"{layer}.log"
    return {"source": "file", "lines": _tail_file(path, lines)}

