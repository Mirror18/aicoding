"""ops 运维代理 HTTP 服务：/healthz、/ops/status、/ops/logs/{layer}、POST /ops/smoke。"""

from __future__ import annotations

import json
import logging
import os
import re
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from logs import LAYER_SERVICE, LOG_DIR, _logs_for_layer
from status import (
    _LAST_SMOKE,
    _SMOKE_LOCK,
    ROOT,
    collect_status,
)

logger = logging.getLogger(__name__)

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
    logging.basicConfig(level=logging.INFO)
    logger.info("aicoding ops proxy on http://%s:%s (root=%s)", host, port, ROOT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:  # pragma: no cover
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
