"""HTTP 客户端响应包络解包工具（与 platform_bridge.envelope 配套）。"""
from __future__ import annotations

from typing import Any


def unwrap(data: Any) -> Any:
    """若响应为统一包络则提取 data，否则原样返回（兼容旧服务/外部 OpenAI API）。"""
    if isinstance(data, dict) and {"code", "message", "data", "trace_id"}.issubset(data.keys()):
        return data["data"]
    return data


def unwrap_error(status: int, data: Any) -> str:
    """从统一包络或历史错误体提取可读消息。"""
    if isinstance(data, dict):
        if "message" in data and isinstance(data["message"], str):
            return data["message"]
        err = data.get("error")
        if isinstance(err, dict) and isinstance(err.get("message"), str):
            return err["message"]
        if isinstance(err, str):
            return err
    return f"HTTP {status}"
