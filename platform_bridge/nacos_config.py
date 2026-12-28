"""Nacos 统一配置读取器（微服务模式唯一配置真相源，见 docs/api-conventions.md §6）。

- 从 `AICODING_NACOS_SERVER` / `AICODING_NACOS_GROUP` 指向 Nacos，读取 `common.yaml` 与 `<service>.yaml`；
- 适配 Nacos 3.x：走 v3 client OpenAPI（`/nacos/v3/client/cs/config`），Bearer token 自动登录与刷新；
- `AICODING_NACOS_SERVER` 允许省略 scheme（自动补 `http://`）；
- 配置值支持 `${ENV_VAR:default}` 占位符，由本模块统一用进程环境变量解析（密钥不进配置中心明文）；
- 仅支持标准库（urllib + yaml 可选），不增加运行期依赖；
- 独立运行模式（未配置 Nacos）返回空配置，各层使用本地默认开发配置；
- 配置项优先顺序：显式环境变量覆盖 > Nacos `<service>.yaml` > Nacos `common.yaml` > default；
- 已配置 `AICODING_NACOS_SERVER` 但拉取失败 → 抛 NacosConfigError（硬失败，禁止静默使用默认值）。
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import urllib.parse
import urllib.request

logger = logging.getLogger(__name__)

_PLACEHOLDER = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?::([^}]*))?\}")
_TOKEN_TTL_SECONDS = 5 * 60
_LOAD_CACHE_TTL_SECONDS = 5.0

_lock = threading.Lock()
_token: str = ""
_token_expire_at: float = 0.0
_load_cache: dict[tuple[str, str, str], tuple[float, dict]] = {}


class NacosConfigError(RuntimeError):
    """微服务模式（已配置 AICODING_NACOS_SERVER）下拉取 Nacos 失败：硬失败，不静默兜底。"""


def _raw_server() -> str:
    return os.environ.get("AICODING_NACOS_SERVER", "").strip()


def nacos_server() -> str:
    """规范化后的 Nacos 基础地址（含 scheme，去掉尾部 `/` 与 `/nacos` 后缀）。"""
    raw = _raw_server().rstrip("/")
    if not raw:
        return ""
    if "://" not in raw:
        raw = "http://" + raw
    if raw.endswith("/nacos"):
        raw = raw[: -len("/nacos")]
    return raw


def nacos_group() -> str:
    return os.environ.get("AICODING_NACOS_GROUP", "aicoding").strip() or "aicoding"


def nacos_namespace() -> str:
    return os.environ.get("AICODING_NACOS_NAMESPACE", "public").strip() or "public"


def nacos_username() -> str:
    return os.environ.get("AICODING_NACOS_USER", "nacos")


def nacos_password() -> str:
    return os.environ.get("AICODING_NACOS_PASSWORD", "nacos")


def enabled() -> bool:
    return bool(_raw_server())


def clear_cache() -> None:
    """清空 token 与配置缓存（测试/热更新用）。"""
    global _token, _token_expire_at
    with _lock:
        _token = ""
        _token_expire_at = 0.0
        _load_cache.clear()


def _resolve_placeholders(value):
    """递归解析 `${VAR:default}` 占位符（非字符串原样返回）。"""
    if isinstance(value, str):
        def repl(match: re.Match[str]) -> str:
            name, default = match.group(1), match.group(2)
            if name in os.environ:
                return os.environ[name]
            return default if default is not None else ""

        return _PLACEHOLDER.sub(repl, value)
    if isinstance(value, dict):
        return {k: _resolve_placeholders(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_resolve_placeholders(v) for v in value]
    return value


def _login(server: str) -> str:
    """Nacos 3 v3 登录换取 accessToken（带缓存）。"""
    global _token, _token_expire_at
    with _lock:
        now = time.time()
        if _token and now < _token_expire_at:
            return _token
        url = f"{server}/nacos/v3/auth/user/login"
        data = urllib.parse.urlencode({
            "username": nacos_username(),
            "password": nacos_password(),
            "tenant": nacos_namespace(),
        }).encode("utf-8")
        req = urllib.request.Request(url, data=data, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=3) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            logger.error(
                "event=degrade component=nacos_config reason=login_failed action=hard_fail "
                "url=%s error=%s", url, exc,
            )
            raise NacosConfigError(f"Nacos 登录失败（{url}）: {exc}") from exc
        token = payload.get("accessToken") or ""
        if not token:
            raise NacosConfigError(f"Nacos 登录未返回 accessToken（{url}）: {payload}")
        ttl = payload.get("tokenTtl") or _TOKEN_TTL_SECONDS
        try:
            ttl = min(float(ttl), _TOKEN_TTL_SECONDS)
        except (TypeError, ValueError):
            ttl = _TOKEN_TTL_SECONDS
        _token = token
        _token_expire_at = time.time() + max(ttl - 30, 10)
        return _token


def _http_get_config(server: str, data_id: str, group: str, namespace: str, token: str) -> str:
    query = urllib.parse.urlencode({
        "dataId": data_id,
        "groupName": group,
        "namespaceId": namespace,
    })
    url = f"{server}/nacos/v3/client/cs/config?{query}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=3) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("code") not in (0, None):
        raise NacosConfigError(
            f"Nacos 配置读取失败 data_id={data_id} group={group} code={payload.get('code')} "
            f"message={payload.get('message')}"
        )
    data = payload.get("data") or {}
    content = data.get("content") if isinstance(data, dict) else None
    if content is None:
        raise NacosConfigError(
            f"Nacos 配置不存在 data_id={data_id} group={group} namespace={namespace}"
        )
    return content


def _parse_config(text: str) -> dict:
    try:
        import yaml  # type: ignore
    except ImportError as exc:
        raise NacosConfigError(
            "解析 Nacos YAML 配置缺少 PyYAML（请在运行环境安装 pyyaml>=6.0）"
        ) from exc
    try:
        data = yaml.safe_load(text) or {}
    except Exception as exc:  # noqa: BLE001 - 解析失败硬失败，禁止静默返回空配置
        raise NacosConfigError(f"Nacos 配置 YAML 解析失败: {exc}") from exc
    if not isinstance(data, dict):
        raise NacosConfigError("Nacos 配置顶层必须是 YAML mapping")
    return data


def fetch_config(data_id: str) -> dict:
    """读取单个 Nacos dataId（支持 yaml/json），自动解析占位符。

    兜底政策：
    - 未配置 AICODING_NACOS_SERVER（单机独立运行）→ 返回空字典，各层走本地 TOML/环境变量；
    - 已配置但拉取失败 → 抛 NacosConfigError（硬失败，禁止静默使用默认值）。
    """
    server = nacos_server()
    if not server:
        return {}
    url_desc = f"{server} data_id={data_id} group={nacos_group()}"
    try:
        token = _login(server)
        try:
            text = _http_get_config(server, data_id, nacos_group(), nacos_namespace(), token)
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                clear_cache()
                text = _http_get_config(
                    server, data_id, nacos_group(), nacos_namespace(), _login(server)
                )
            else:
                raise
    except NacosConfigError:
        raise
    except Exception as exc:  # noqa: BLE001 - 硬失败
        logger.error(
            "event=degrade component=nacos_config reason=fetch_failed action=hard_fail "
            "%s error=%s", url_desc, exc,
        )
        raise NacosConfigError(
            f"Nacos 配置拉取失败（已配置 AICODING_NACOS_SERVER={server}）: "
            f"data_id={data_id} error={exc}"
        ) from exc
    parsed = _parse_config(text)
    return _resolve_placeholders(parsed)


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
