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


def tenant() -> str:
    return os.environ.get("AICODING_TENANT_ID", "default")


def store_bytes(key: str, data: bytes, content_type: str = "application/octet-stream") -> str | None:
    """以 multipart 上传字节到 storage-service，返回对象 key；失败返回 None。"""
    if not enabled():
        return None
    boundary = "----AICodingBoundary7MA4YWxkTrZu0gW"
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{os.path.basename(key)}\"\r\n"
        f"Content-Type: {content_type}\r\n\r\n".encode(),
        data,
        f"\r\n--{boundary}--\r\n".encode(),
    ]
    body = b"".join(parts)
    url = f"{base_url()}/objects?tenant={urllib.parse.quote(tenant())}&path={urllib.parse.quote(os.path.dirname(key))}"
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    })
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = json.loads(resp.read().decode())
            return result.get("key")
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=upload_failed fallback=local key=%s error=%s", key, exc)
        return None


def store_json(key: str, payload: object) -> str | None:
    data = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    return store_bytes(key, data, "application/json")


def get_bytes(key: str) -> bytes | None:
    if not enabled():
        return None
    url = f"{base_url()}/objects/{urllib.parse.quote(key)}"
    try:
        with urllib.request.urlopen(url, timeout=30) as resp:
            return resp.read()
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=download_failed fallback=local key=%s error=%s", key, exc)
        return None


def presign(key: str, method: str = "GET", expires: int = 900) -> dict | None:
    if not enabled():
        return None
    url = f"{base_url()}/presign?key={urllib.parse.quote(key)}&method={method}&expiresSeconds={expires}"
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            return json.loads(resp.read().decode())
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=storage reason=presign_failed fallback=none key=%s error=%s", key, exc)
        return None
