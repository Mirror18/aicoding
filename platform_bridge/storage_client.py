"""共享对象存储客户端：经网关/直连 storage-service 存取产物（SeaweedFS 存文件，PG 存元数据）。

- `AICODING_STORAGE_BACKEND=local|service`，默认 `local`；
- `AICODING_STORAGE_URL` 默认 `http://storage-service:8650/api/storage`（容器内可用 `http://storage-service:8650/api/storage`）；
- 失败仅告警（event=degrade），由调用方降级到本地目录，不中断业务。
"""
from __future__ import annotations

import json
import logging
from platform_bridge import nacos_config
import os
import urllib.error
import urllib.parse
import urllib.request

logger = logging.getLogger(__name__)


def enabled() -> bool:
    return nacos_config.get("aicoding.storage-backend", os.environ.get("AICODING_STORAGE_BACKEND", "local")).lower() == "service"


def base_url() -> str:
    return nacos_config.get("aicoding.storage-url", os.environ.get("AICODING_STORAGE_URL", "http://storage-service:8650/api/storage")).rstrip("/")


def default_tenant() -> str:
    return os.environ.get("AICODING_TENANT_ID", "default")


def tenant() -> str:
    """向后兼容的默认租户读取函数。"""
    return default_tenant()


def _headers(tenant: str | None = None, trace_id: str | None = None, user: str | None = None) -> dict[str, str]:
    headers = {
        "X-Tenant-Id": tenant or default_tenant(),
        "X-User-Id": user or "service",
        "X-Roles": "service",
    }
    if trace_id:
        headers["X-Trace-Id"] = trace_id
    return headers


def store_bytes(key: str, data: bytes, content_type: str = "application/octet-stream", *,
                tenant: str | None = None, trace_id: str | None = None, user: str | None = None) -> str | None:
    """以 multipart 上传字节到 storage-service，返回对象 key；失败返回 None。"""
    if not enabled():
        return None
    eff_tenant = tenant or default_tenant()
    boundary = "----AICodingBoundary7MA4YWxkTrZu0gW"
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{os.path.basename(key)}\"\r\n"
        f"Content-Type: {content_type}\r\n\r\n".encode(),
        data,
        f"\r\n--{boundary}--\r\n".encode(),
    ]
    body = b"".join(parts)
    url = f"{base_url()}/objects?tenant={urllib.parse.quote(eff_tenant)}&path={urllib.parse.quote(os.path.dirname(key))}"
    headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    headers.update(_headers(tenant=eff_tenant, trace_id=trace_id, user=user))
    req = urllib.request.Request(url, data=body, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = json.loads(resp.read().decode())
            object_key = result.get("key")
            logger.info("event=storage_upload key=%s object_key=%s tenant=%s", key, object_key, eff_tenant)
            return object_key
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=upload_failed fallback=local key=%s error=%s", key, exc)
        return None


def store_json(key: str, payload: object, *, tenant: str | None = None, trace_id: str | None = None) -> str | None:
    data = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    return store_bytes(key, data, "application/json", tenant=tenant, trace_id=trace_id)


def get_bytes(key: str, *, tenant: str | None = None, trace_id: str | None = None) -> bytes | None:
    if not enabled():
        return None
    url = f"{base_url()}/objects/{urllib.parse.quote(key)}"
    req = urllib.request.Request(url, headers=_headers(tenant=tenant, trace_id=trace_id))
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.read()
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=download_failed fallback=local key=%s error=%s", key, exc)
        return None


def presign(key: str, method: str = "GET", expires: int = 900, *,
            tenant: str | None = None, trace_id: str | None = None) -> dict | None:
    if not enabled():
        return None
    url = f"{base_url()}/presign?key={urllib.parse.quote(key)}&method={urllib.parse.quote(method)}&expiresSeconds={expires}"
    req = urllib.request.Request(url, headers=_headers(tenant=tenant, trace_id=trace_id))
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode())
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=presign_failed fallback=none key=%s error=%s", key, exc)
        return None
