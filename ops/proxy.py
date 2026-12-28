#!/usr/bin/env python3
"""根目录轻量运维代理（纯标准库，默认 :8090）。

为管理后台「全局运维控制台 / 拓扑大盘」提供：
  GET  /healthz
  GET  /ops/status          L0–L5 健康探活、PID、日志尾部与 Docker 基础设施状态
  GET  /ops/logs/{layer}    优先查 Loki API（service 标签），Loki 不可用时回退 .run/logs/{layer}.log 尾部
  POST /ops/smoke           执行 ./scripts/smoke.sh 并以流式文本返回实时输出与退出码
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlencode, urlparse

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
        print(f"[WARN] AICODING_OPS_SERVICES JSON 非法，回退默认清单: {exc}", file=sys.stderr)
        return [dict(s) for s in SERVICES]
    if not isinstance(items, list):
        print("[WARN] AICODING_OPS_SERVICES 必须是数组，回退默认清单", file=sys.stderr)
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


def _tail_file(path: Path, lines: int = 20) -> list[str]:
    if not path.is_file():
        return []
    try:
        content = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return content[-max(1, min(lines, 500)):]


def _loki_lines(layer: str, lines: int = 40, *, timeout: float = 1.5) -> list[str]:
    """走 Loki 官方 HTTP API 查询指定层/服务日志（LogQL: {job="aicoding",service="<svc>"}）。"""
    service = LAYER_SERVICE.get(layer, layer)
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", service):
        return []
    limit = max(1, min(lines, 500))
    now_ns = time.time_ns()
    query = f'{{job="{LOKI_JOB}",service="{service}"}}'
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


def _logs_for_layer(layer: str, lines: int = 40) -> dict[str, Any]:
    """优先取 Loki 日志；Loki 不可用/无命中时回退本地文件（standalone 形态）。"""
    try:
        loki_lines = _loki_lines(layer, lines)
        if loki_lines:
            return {"source": "loki", "lines": loki_lines}
    except Exception as exc:  # noqa: BLE001 - 显式降级到文件
        print(f"[WARN] Loki 查询失败 layer={layer} error={exc}，回退文件 tail", file=sys.stderr)
    path = LOG_DIR / f"{layer}.log"
    return {"source": "file", "lines": _tail_file(path, lines)}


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


SMOKE_COMMAND = (
    "set -o pipefail; "
    "if [ -f .run/env.sh ]; then source .run/env.sh; fi; "
    "bash scripts/smoke.sh"
)


def make_handler(root: Path = ROOT):
    class Handler(BaseHTTPRequestHandler):
        server_version = "aicoding-ops/0.1"
        protocol_version = "HTTP/1.1"

        def _cors_headers(self) -> None:
            # 微服务模式（AICODING_CORS_STANDALONE=false）下 CORS 收口到 api-gateway，避免双头
            if os.environ.get("AICODING_CORS_STANDALONE", "true").lower() == "false":
                return
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def _send_json(self, status: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self._cors_headers()
            self.end_headers()
            self.wfile.write(raw)

        def _send_text(self, status: int, text: str) -> None:
            raw = text.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self._cors_headers()
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self.send_response(204)
            self._cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            path = parsed.path
            query = parse_qs(parsed.query)
            if path == "/healthz":
                return self._send_json(200, {"status": "ok", "layer": "ops"})
            if path == "/ops/status":
                logs = int((query.get("logs") or ["8"])[0] or 8)
                return self._send_json(200, collect_status(include_logs=logs))
            if path == "/ops/smoke/status":
                return self._send_json(200, dict(_LAST_SMOKE))
            if path.startswith("/ops/logs/"):
                layer = path[len("/ops/logs/"):]
                if not re.fullmatch(r"[a-zA-Z0-9_-]+", layer):
                    return self._send_json(400, {"error": {"message": "非法 layer", "code": "bad_request"}})
                lines = int((query.get("lines") or ["200"])[0] or 200)
                log_res = _logs_for_layer(layer, lines)
                log_path = LOG_DIR / f"{layer}.log"
                return self._send_json(
                    200,
                    {
                        "layer": layer,
                        "service": LAYER_SERVICE.get(layer, layer),
                        "source": log_res["source"],
                        "path": str(log_path),
                        "exists": log_path.is_file(),
                        "lines": log_res["lines"],
                    },
                )
            return self._send_json(404, {"error": {"message": f"未知路径: {path}", "code": "not_found"}})

        def do_POST(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            length = int(self.headers.get("Content-Length") or 0)
            if length > 0:
                self.rfile.read(min(length, 1024 * 1024))
            if parsed.path != "/ops/smoke":
                return self._send_json(404, {"error": {"message": f"未知路径: {parsed.path}", "code": "not_found"}})
            if not _SMOKE_LOCK.acquire(blocking=False):
                return self._send_json(409, {"error": {"message": "smoke 已在运行", "code": "smoke_running"}})

            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Accel-Buffering", "no")
            self._cors_headers()
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            _LAST_SMOKE.update(
                {
                    "running": True,
                    "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "exit_code": None,
                    "finished_at": None,
                }
            )
            try:
                env = dict(os.environ)
                env.setdefault("PYTHONUNBUFFERED", "1")
                proc = subprocess.Popen(
                    ["bash", "-lc", SMOKE_COMMAND],
                    cwd=str(root),
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    bufsize=1,
                )
                assert proc.stdout is not None
                for line in proc.stdout:
                    try:
                        self.wfile.write(line.encode("utf-8", "replace"))
                        self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError):
                        break
                exit_code = proc.wait()
                try:
                    self.wfile.write(f"\n[smoke exit_code={exit_code}]\n".encode("utf-8"))
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    pass
                _LAST_SMOKE.update(
                    {
                        "running": False,
                        "exit_code": exit_code,
                        "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    }
                )
            except Exception as exc:  # noqa: BLE001
                try:
                    self.wfile.write(f"\n[ops error] {type(exc).__name__}: {exc}\n".encode("utf-8"))
                except Exception:  # noqa: BLE001
                    pass
                _LAST_SMOKE.update(
                    {
                        "running": False,
                        "exit_code": -1,
                        "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    }
                )
            finally:
                _SMOKE_LOCK.release()

        def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003
            return

    return Handler


def main() -> int:
    host = os.environ.get("AICODING_OPS_HOST", "127.0.0.1")
    port = int(os.environ.get("AICODING_OPS_PORT", "8090"))
    server = ThreadingHTTPServer((host, port), make_handler(ROOT))
    print(f"[INFO] aicoding ops proxy on http://{host}:{port} (root={ROOT})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:  # pragma: no cover
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
