"""统一日志：把 trace_id/span_id/service/layer 注入每条日志并输出结构化 JSON。

用法（各层 cli.py / __main__.py 启动时调用一次）：
    from platform_bridge.log_config import configure_logging
    configure_logging("L2", "l2-agent")

- HTTP 中间件读/生成 X-Trace-Id → contextvar → 向下游透传 + 响应回写；
- logging.Filter 从 contextvar 注入 trace_id/span_id；
- 异步任务创建时复制 contextvar（asyncio.create_task 包装）。
"""
from __future__ import annotations

import contextvars
import json
import logging
import sys
import uuid
from datetime import datetime, timezone

trace_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("trace_id", default="")
span_id_var: contextvars.ContextVar[str] = contextvars.ContextVar("span_id", default="")


def new_trace_id() -> str:
    return f"tr_{uuid.uuid4().hex[:16]}"


def new_span_id() -> str:
    return f"sp_{uuid.uuid4().hex[:16]}"


def set_trace_context(trace_id: str, span_id: str = "") -> None:
    trace_id_var.set(trace_id or new_trace_id())
    span_id_var.set(span_id or "")


def get_trace_id() -> str:
    return trace_id_var.get()


class TraceContextFilter(logging.Filter):
    def __init__(self, layer: str, service: str) -> None:
        super().__init__()
        self.layer = layer
        self.service = service

    def filter(self, record: logging.LogRecord) -> bool:
        record.trace_id = trace_id_var.get()
        record.span_id = span_id_var.get()
        scope = getattr(record, "scope", None)
        if isinstance(scope, dict) and scope.get("trace_id"):
            record.trace_id = scope["trace_id"]
        record.service = self.service
        record.layer = self.layer
        return True


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        scope = getattr(record, "scope", None)
        tid = (getattr(record, "trace_id", "") or "") or (scope.get("trace_id", "") if isinstance(scope, dict) else "")
        doc = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
            "level": record.levelname,
            "service": getattr(record, "service", ""),
            "layer": getattr(record, "layer", ""),
            "trace_id": tid,
            "span_id": getattr(record, "span_id", "") or "",
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if record.exc_info:
            doc["exc"] = self.formatException(record.exc_info)
        for key in ("event", "component", "reason", "fallback"):
            if hasattr(record, key):
                doc[key] = getattr(record, key)
        return json.dumps(doc, ensure_ascii=False)


def configure_logging(layer: str, service: str, level: int = logging.INFO) -> None:
    """配置根日志为 JSON 并挂载 trace_id 注入 filter（幂等）。"""
    root = logging.getLogger()
    if getattr(root, "_aicoding_configured", False):
        return
    flt = TraceContextFilter(layer, service)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(flt)
    for existing in list(root.handlers):
        root.removeHandler(existing)
    root.addHandler(handler)
    root.setLevel(level)
    root._aicoding_configured = True  # type: ignore[attr-defined]


_METRICS: dict = {}


def _prom_metrics():
    """惰性初始化 Prometheus 指标（默认 registry；重复初始化复用已有 collector）。"""
    if _METRICS:
        return _METRICS
    from prometheus_client import Counter, Histogram

    try:
        requests = Counter(
            "aicoding_http_requests_total",
            "HTTP requests handled by an aicoding layer",
            ["layer", "service", "method", "status"],
        )
        latency = Histogram(
            "aicoding_http_request_duration_seconds",
            "HTTP request latency by layer/service",
            ["layer", "service", "method"],
        )
    except ValueError:
        from prometheus_client import REGISTRY

        requests = REGISTRY._names_to_collectors["aicoding_http_requests_total"]
        latency = REGISTRY._names_to_collectors["aicoding_http_request_duration_seconds"]
    _METRICS.update({"requests": requests, "latency": latency})
    return _METRICS


def install_fastapi_trace_middleware(app, *, layer: str, service: str) -> None:
    """给 FastAPI/Starlette 挂 X-Trace-Id 中间件（读/生成/透传/回写 + contextvar），并暴露 /metrics。"""
    import time

    from starlette.middleware.base import BaseHTTPMiddleware
    from starlette.responses import Response

    configure_logging(layer, service)
    metrics = _prom_metrics()

    class TraceMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request, call_next):
            tid = request.headers.get("X-Trace-Id") or new_trace_id()
            sid = request.headers.get("X-Span-Id") or new_span_id()
            # ASGI scope 存入 trace_id，供 uvicorn.access 日志读取
            if hasattr(request, "scope") and isinstance(request.scope, dict):
                request.scope["trace_id"] = tid
            token_t = trace_id_var.set(tid)
            token_s = span_id_var.set(sid)
            request.state.trace_id = tid
            start = time.perf_counter()
            status = "500"
            try:
                response = await call_next(request)
                status = str(response.status_code)
                response.headers["X-Trace-Id"] = tid
                if getattr(request.state, "span_id", None):
                    response.headers["X-Span-Id"] = request.state.span_id
                else:
                    response.headers["X-Span-Id"] = sid
                return response
            finally:
                trace_id_var.reset(token_t)
                span_id_var.reset(token_s)
                metrics["latency"].labels(layer, service, request.method).observe(
                    max(time.perf_counter() - start, 0.0)
                )
                metrics["requests"].labels(layer, service, request.method, status).inc()

    app.add_middleware(TraceMiddleware)

    def _metrics_endpoint():
        from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

        return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)

    try:
        app.add_api_route("/metrics", _metrics_endpoint, methods=["GET"], include_in_schema=False)
    except Exception:  # noqa: BLE001 - 测试替身 app 可能无 add_api_route
        pass

    # Uvicorn access 日志由 ASGI 层直接发到 uvicorn.access，不经过 Starlette BaseHTTPMiddleware；
    # 用 ASGI 中间件把 scope['trace_id'] 转成日志 filter 可读的 contextvar。
    class _AsgiTraceBridge:
        def __init__(self, inner):
            self.inner = inner
            self.state = getattr(inner, "state", None)

        def __getattr__(self, name):
            return getattr(self.inner, name)

        async def __call__(self, scope, receive, send):
            if scope.get("type") != "http":
                await self.inner(scope, receive, send)
                return
            tid = scope.get("trace_id") or scope.get("headers") and dict(scope.get("headers") or {}).get(b"x-trace-id", b"").decode() or new_trace_id()
            sid = scope.get("span_id") or dict(scope.get("headers") or {}).get(b"x-span-id", b"").decode()
            scope["trace_id"] = tid
            token = trace_id_var.set(tid)
            token_s = span_id_var.set(sid)
            try:
                await self.inner(scope, receive, send)
            finally:
                trace_id_var.reset(token)
                span_id_var.reset(token_s)

    # 最外层包装 uvicorn 的 app（只对 uvicorn.access 生效）
    if not getattr(app, "_aicoding_asgi_bridge", False):
        app = _AsgiTraceBridge(app)
        app._aicoding_asgi_bridge = True
    return app
