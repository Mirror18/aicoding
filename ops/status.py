"""ops 服务探活、PID、Docker 基础设施与 smoke 状态汇总。"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from logs import LOG_DIR, _logs_for_layer

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[1]
RUN_DIR = ROOT / ".run"
LOG_DIR = RUN_DIR / "logs"

PID_DIR = RUN_DIR / "pids"


SERVICES: list[dict[str, Any]] = [
    {"key": "l0", "name": "L0 推理引擎", "port": 8000, "url": "http://127.0.0.1:8000"},
    {"key": "l1", "name": "L1 模型网关", "port": 8100, "url": "http://127.0.0.1:8100"},
    {"key": "l2", "name": "L2 Agent 运行时", "port": 8200, "url": "http://127.0.0.1:8200"},
    {"key": "l3", "name": "L3 工作流编排", "port": 8300, "url": "http://127.0.0.1:8300"},
    {"key": "l4", "name": "L4 应用与知识层", "port": 8400, "url": "http://127.0.0.1:8400"},
    {"key": "l5", "name": "L5 评测飞轮", "port": 8500, "url": "http://127.0.0.1:8500"},
]


def load_services() -> list[dict[str, Any]]:
    """加载运维服务清单：AICODING_OPS_SERVICES（JSON 数组）> 默认 6 层。

    单项形如 {"key": "l1", "name": "...", "url": "http://host:8100"}；
    port 缺省时从 url 解析，仅用于展示。
    """
    raw = os.environ.get("AICODING_OPS_SERVICES", "").strip()
    if not raw:
        return [dict(s) for s in SERVICES]
    try:
        items = json.loads(raw)
    except json.JSONDecodeError as exc:
        logger.warning("AICODING_OPS_SERVICES JSON 非法，回退默认清单: %s", exc)
        return [dict(s) for s in SERVICES]
    if not isinstance(items, list):
        logger.warning("AICODING_OPS_SERVICES 必须是数组，回退默认清单")
        return [dict(s) for s in SERVICES]
    out: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict) or not item.get("key") or not item.get("url"):
            continue
        entry = dict(item)
        entry.setdefault("name", str(entry["key"]))
        try:
            entry.setdefault("port", urlparse(str(entry["url"])).port or 0)
        except ValueError:
            entry.setdefault("port", 0)
        out.append(entry)
    return out or [dict(s) for s in SERVICES]


def collect_status(include_logs: int = 8) -> dict[str, Any]:
    services: list[dict[str, Any]] = []
    for svc in load_services():
        probe = _probe(svc["url"])
        pid = _read_pid(str(svc["key"]))
        log_path = LOG_DIR / f"{svc['key']}.log"
        log_res = _logs_for_layer(str(svc["key"]), include_logs)
        services.append(
            {
                **svc,
                **probe,
                "pid": pid,
                "log_path": str(log_path),
                "log_source": log_res["source"],
                "log_tail": log_res["lines"],
            }
        )
    return {
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "root": str(ROOT),
        "services": services,
        "infra": _docker_ps(),
        "smoke": dict(_LAST_SMOKE),
    }


_SMOKE_LOCK = threading.Lock()
_LAST_SMOKE: dict[str, Any] = {"running": False, "started_at": None, "exit_code": None, "finished_at": None}


def _probe(url: str, timeout: float = 1.5) -> dict[str, Any]:
    started = time.perf_counter()
    try:
        req = urllib.request.Request(f"{url}/healthz", method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            status = resp.status
        latency = round((time.perf_counter() - started) * 1000.0, 2)
        body: Any
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = raw
        return {"up": status == 200, "status_code": status, "latency_ms": latency, "health": body}
    except Exception as exc:  # noqa: BLE001
        return {
            "up": False,
            "status_code": None,
            "latency_ms": round((time.perf_counter() - started) * 1000.0, 2),
            "error": f"{type(exc).__name__}: {exc}"[:200],
        }


def _read_pid(layer: str) -> int | None:
    path = PID_DIR / f"{layer}.pid"
    if not path.is_file():
        return None
    for token in path.read_text(encoding="utf-8", errors="replace").split():
        try:
            pid = int(token)
        except ValueError:
            continue
        try:
            os.kill(pid, 0)
            return pid
        except OSError:
            continue
    return None



def _docker_ps() -> list[dict[str, Any]]:
    try:
        completed = subprocess.run(
            ["docker", "ps", "--format", "{{json .}}"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return []
    out: list[dict[str, Any]] = []
    for line in completed.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError:
            continue
        name = str(item.get("Names") or "")
        if not name.startswith("aicoding"):
            continue
        out.append(
            {
                "name": name,
                "image": item.get("Image"),
                "state": item.get("State"),
                "status": item.get("Status"),
                "ports": item.get("Ports"),
            }
        )
    out.sort(key=lambda x: x["name"])
    return out

