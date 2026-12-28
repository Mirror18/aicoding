"""共享审计事件客户端：best-effort 向 audit-service 发送审计事件（不中断业务）。

- `AICODING_AUDIT_ENABLED=true` 时启用，默认关闭（保持单测与离线兼容）；
- `AICODING_AUDIT_URL` 默认 `http://audit-service:8660/api/audit`（容器内可用 `http://audit-service:8660/api/audit`）；
- 网关鉴权开启时从 `X-User-Id`/`X-Tenant-Id`/`X-Trace-Id` 取身份；失败仅告警。
"""
from __future__ import annotations

import json
import logging
from platform_bridge import nacos_config
import os
import threading
import urllib.request

logger = logging.getLogger(__name__)


def enabled() -> bool:
    return nacos_config.get("aicoding.audit-enabled", os.environ.get("AICODING_AUDIT_ENABLED", "false")).lower() == "true"


def base_url() -> str:
    return nacos_config.get("aicoding.audit-url", os.environ.get("AICODING_AUDIT_URL", "http://audit-service:8660/api/audit")).rstrip("/")


def emit(action: str, *, actor: str = "anonymous", actor_type: str = "user",
         tenant: str = "default", resource: str = "", result: str = "success",
         trace_id: str = "", detail: dict | None = None) -> None:
    """异步 best-effort 写入审计事件。"""
    if not enabled():
        return
    payload = {
        "action": action, "actor_id": actor, "actor_type": actor_type,
        "tenant_id": tenant, "resource": resource, "result": result,
        "trace_id": trace_id, "detail": detail or {},
    }
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "X-User-Id": actor,
        "X-Tenant-Id": tenant,
        "X-Roles": "service",
    }
    if trace_id:
        headers["X-Trace-Id"] = trace_id
    req = urllib.request.Request(f"{base_url()}/events", data=data, method="POST", headers=headers)
    def send():
        try:
            with urllib.request.urlopen(req, timeout=5):
                pass
        except Exception as exc:  # noqa: BLE001
            logger.error("event=audit_write_failed component=audit reason=emit_failed action=%s error=%s", action, exc)
    threading.Thread(target=send, daemon=True).start()


def from_request(request, action: str, *, resource: str = "",
                 actor_type: str = "user", result: str = "success", detail: dict | None = None) -> None:
    """从 FastAPI Request 抽取网关注入的身份头与 trace_id 并发送审计。"""
    headers = getattr(request, "headers", {})
    emit(action,
         actor=headers.get("X-User-Id", "anonymous"),
         actor_type=actor_type,
         tenant=headers.get("X-Tenant-Id", "default"),
         resource=resource, result=result,
         trace_id=headers.get("X-Trace-Id", ""), detail=detail)
