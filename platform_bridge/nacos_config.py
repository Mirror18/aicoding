"""Nacos 统一配置读取器（微服务模式唯一配置真相源，见 docs/api-conventions.md §6）。

- 合并 common.yaml + `<service>.yaml` 并扁平化为 `aicoding.*` 键；
- 环境变量覆盖优先级：显式环境变量 > Nacos `<service>.yaml` > Nacos `common.yaml` > default；
- HTTP 拉取/登录/占位符解析见 `nacos_client.py`（本文件 re-export 以保持对外 API 不变）。
"""
from __future__ import annotations

import os
import time

from platform_bridge.nacos_client import (  # noqa: F401  (re-export 兼容)
    NacosConfigError,
    _raw_server,
    _resolve_placeholders,
    clear_client_cache,
    enabled,
    fetch_config,
    nacos_group,
    nacos_namespace,
    nacos_password,
    nacos_server,
    nacos_username,
)

_LOAD_CACHE_TTL_SECONDS = 5.0
_load_cache: dict[tuple[str, str, str], tuple[float, dict]] = {}


def clear_cache() -> None:
    """清空 token 与配置缓存（测试/热更新用）。"""
    clear_client_cache()
    _load_cache.clear()


_SERVICE_DATA_ID = {
    "l1-gateway": "l1",
    "l2-agent": "l2",
    "l3-workflow": "l3",
    "l4-app": "l4",
    "l5-eval": "l5",
    "api-gateway": "gateway",
    "auth-service": "auth",
    "trace-service": "trace",
    "storage-service": "storage",
    "audit-service": "audit",
}


def _service_name(service: str | None) -> str | None:
    if service:
        return service
    return os.environ.get("AICODING_SERVICE") or None


def _service_data_id(service: str) -> str:
    return _SERVICE_DATA_ID.get(service, service)


def _deep_merge(target: dict, source: dict) -> None:
    for k, v in source.items():
        if isinstance(v, dict) and isinstance(target.get(k), dict):
            _deep_merge(target[k], v)
        else:
            target[k] = v


def _flatten(data: dict, prefix: str = "", out: dict | None = None) -> dict:
    out = out if out is not None else {}
    for k, v in data.items():
        key = f"{prefix}.{k}" if prefix else str(k)
        if isinstance(v, dict):
            _flatten(v, key, out)
        else:
            out[key] = v
    return out


def load(service: str | None = None) -> dict:
    """合并 common.yaml + <service>.yaml；返回扁平化 `aicoding.*` 键。"""
    server = nacos_server()
    if not server:
        return {}
    svc = _service_name(service)
    svc_key = svc or ""
    group = nacos_group()
    cache_key = (server, group, svc_key)
    now = time.time()
    cached = _load_cache.get(cache_key)
    if cached and now - cached[0] < _LOAD_CACHE_TTL_SECONDS:
        return dict(cached[1])
    merged: dict = {}
    data_ids = ["common.yaml"]
    if svc:
        data_ids.append(f"{_service_data_id(svc)}.yaml")
    for data_id in data_ids:
        _deep_merge(merged, fetch_config(data_id))
    flat = _flatten(merged)
    _load_cache[cache_key] = (now, flat)
    return dict(flat)


def get(key: str, default: str = "", *, service: str | None = None) -> str:
    """读取配置项：非空环境变量 > Nacos 配置 > default。

    环境变量名由去掉 `aicoding.` 前缀后的 key 转换而来：
    `aicoding.trace-backend` -> `AICODING_TRACE_BACKEND`。
    空字符串环境变量不覆盖 Nacos/默认值（避免启动脚本导出的空值造成静默覆盖）。
    """
    env_base = key[len("aicoding."):] if key.startswith("aicoding.") else key
    env_key = "AICODING_" + env_base.replace(".", "_").replace("-", "_").upper()
    env_value = os.environ.get(env_key)
    if env_value not in (None, ""):
        return env_value
    cfg = load(service)
    if not cfg:
        return default
    value = cfg.get(key)
    if value is None and key.startswith("aicoding."):
        value = cfg.get(key[len("aicoding."):])
    if value is None:
        return default
    return value if isinstance(value, str) else str(value)
