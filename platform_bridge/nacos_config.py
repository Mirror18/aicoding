"""Nacos 统一配置读取器（微服务模式唯一配置真相源，见 docs/api-inventory.md §4）。

- 从 `AICODING_NACOS_SERVER` / `AICODING_NACOS_GROUP` 指向 Nacos，读取 `common.yaml` 与 `<service>.yaml`；
- 仅支持标准库（urllib + yaml 可选），不增加运行期依赖；
- 独立运行模式（未配置 Nacos）返回空配置，各层使用本地默认开发配置；
- 配置项优先顺序：Nacos `common.yaml` < Nacos `<service>.yaml` < 显式环境变量覆盖。
"""
from __future__ import annotations

import json
import logging
import os
import urllib.parse
import urllib.request

logger = logging.getLogger(__name__)


def nacos_server() -> str:
    return os.environ.get("AICODING_NACOS_SERVER", "").strip().rstrip("/")


def nacos_group() -> str:
    return os.environ.get("AICODING_NACOS_GROUP", "aicoding").strip() or "aicoding"


def enabled() -> bool:
    return bool(nacos_server())


class NacosConfigError(RuntimeError):
    """微服务模式（已配置 AICODING_NACOS_SERVER）下拉取 Nacos 失败：硬失败，不静默兜底。"""


def fetch_config(data_id: str) -> dict:
    """读取单个 Nacos dataId（支持 yaml/json）。

    兜底政策：
    - 未配置 AICODING_NACOS_SERVER（单机独立运行）→ 返回空字典，各层走本地 TOML/环境变量；
    - 已配置但拉取失败 → 抛 NacosConfigError（硬失败，禁止静默使用默认值）。
    """
    server = nacos_server()
    if not server:
        return {}
    url = (f"{server}/nacos/v1/cs/configs?dataId={urllib.parse.quote(data_id)}"
           f"&group={urllib.parse.quote(nacos_group())}")
    try:
        with urllib.request.urlopen(url, timeout=3) as resp:
            text = resp.read().decode("utf-8")
    except Exception as exc:  # noqa: BLE001 - 硬失败
        logger.error(
            "event=degrade component=nacos_config reason=fetch_failed action=hard_fail "
            "data_id=%s error=%s", data_id, exc,
        )
        raise NacosConfigError(
            f"Nacos 配置拉取失败（已配置 AICODING_NACOS_SERVER={server}）: "
            f"data_id={data_id} error={exc}"
        ) from exc
    try:
        import yaml
        data = yaml.safe_load(text) or {}
        return data if isinstance(data, dict) else {}
    except ImportError:
        try:
            data = json.loads(text)
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}
    except Exception:
        return {}


def load(service: str | None = None) -> dict:
    """合并 common.yaml + <service>.yaml；返回扁平化 aicoding.* 键（点号路径）。"""
    merged: dict = {}
    for data_id in ("common.yaml", *( [f"{service}.yaml"] if service else [] )):
        _deep_merge(merged, fetch_config(data_id))
    return _flatten(merged)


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


def get(key: str, default: str = "", *, service: str | None = None) -> str:
    """读取配置项：显式环境变量 > Nacos 配置 > default。"""
    env_key = "AICODING_" + key.replace(".", "_").upper()
    if env_key in os.environ:
        return os.environ[env_key]
    cfg = load(service)
    value = cfg.get(key)
    if value is None and key.startswith("aicoding."):
        value = cfg.get(key[len("aicoding."):])
    return str(value) if value is not None else default
