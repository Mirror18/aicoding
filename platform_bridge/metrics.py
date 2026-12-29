"""HTTP 请求指标（Prometheus）：按 layer/service/method/status 统计请求数与延迟。"""

from __future__ import annotations

_METRICS: dict = {}


def prom_metrics():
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
