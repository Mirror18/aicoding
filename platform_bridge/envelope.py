"""统一 HTTP 响应包络中间件（见 docs/api-conventions.md §1/§3）。

对 FastAPI 应用的全部 JSON 响应（含错误）归一为：
  成功 {"code":0,"message":"ok","data":<T>,"trace_id":"..."}
  错误 {"code":<非零整数>,"message":"...","error":{"type","code","details"},"data":null,"trace_id":"..."}

SSE / 二进制 / 204 响应不改写；错误响应不暴露堆栈。
"""
from __future__ import annotations

import json
import uuid
from typing import Any

try:
    from fastapi import FastAPI, Request
    from fastapi.exceptions import RequestValidationError
    from fastapi.responses import JSONResponse
    from starlette.middleware import Middleware
    from starlette.exceptions import HTTPException as StarletteHTTPException
except ImportError:  # L5 标准库报表服务无 FastAPI 依赖
    FastAPI = Request = RequestValidationError = JSONResponse = Middleware = StarletteHTTPException = None  # type: ignore

from platform_bridge.log_config import get_trace_id, span_id_var, trace_id_var

# 与 docs/api-error-codes.md 保持一致
ERROR_CODES: dict[str, int] = {
    "INVALID_ARGUMENT": 40000,
    "MALFORMED_JSON": 40001,
    "INVALID_ENUM": 40002,
    "OUT_OF_RANGE": 40003,
    "MISSING_FIELD": 40004,
    "INVALID_FILE_PATH": 40005,
    "WORKDIR_NOT_FOUND": 40006,
    "UNAUTHENTICATED": 40100,
    "INVALID_TOKEN": 40101,
    "TOKEN_EXPIRED": 40102,
    "INVALID_API_KEY": 40103,
    "INVALID_CREDENTIALS": 40104,
    "INVALID_REFRESH_TOKEN": 40105,
    "PERMISSION_DENIED": 40300,
    "ADMIN_REQUIRED": 40301,
    "TENANT_MISMATCH": 40302,
    "NOT_FOUND": 40400,
    "USER_NOT_FOUND": 40401,
    "SPACE_NOT_FOUND": 40402,
    "RUN_NOT_FOUND": 40403,
    "OBJECT_NOT_FOUND": 40404,
    "THREAD_NOT_FOUND": 40405,
    "CONFLICT": 40900,
    "USERNAME_EXISTS": 40901,
    "INVALID_STATE_TRANSITION": 40902,
    "IDEMPOTENCY_CONFLICT": 40903,
    "PRECONDITION_FAILED": 41200,
    "PAYLOAD_TOO_LARGE": 41300,
    "UNSUPPORTED_MEDIA_TYPE": 41500,
    "UNPROCESSABLE_ENTITY": 42200,
    "RATE_LIMITED": 42900,
    "QUOTA_EXCEEDED": 42901,
    "INTERNAL_ERROR": 50000,
    "UPSTREAM_UNAVAILABLE": 50200,
    "BAD_GATEWAY": 50201,
    "SERVICE_UNAVAILABLE": 50300,
    "UPSTREAM_TIMEOUT": 50400,
}

# 各层历史错误码 -> 统一 error.code
LEGACY_CODE_MAP: dict[str, str] = {
    "bad_request": "INVALID_ARGUMENT",
    "invalid_request_error": "INVALID_ARGUMENT",
    "invalid_app_type": "INVALID_ARGUMENT",
    "missing_files": "INVALID_ARGUMENT",
    "workdir_not_found": "WORKDIR_NOT_FOUND",
    "invalid_file_path": "INVALID_FILE_PATH",
    "not_found": "NOT_FOUND",
    "space_not_found": "SPACE_NOT_FOUND",
    "thread_not_found": "THREAD_NOT_FOUND",
    "conflict": "CONFLICT",
    "http_error": "INVALID_ARGUMENT",
    "api_error": "INTERNAL_ERROR",
    "gateway_error": "INTERNAL_ERROR",
    "internal_error": "INTERNAL_ERROR",
    "upstream_unavailable": "UPSTREAM_UNAVAILABLE",
    "invalid_api_key": "INVALID_API_KEY",
    "rate_limit_exceeded": "RATE_LIMITED",
    "quota_exceeded": "QUOTA_EXCEEDED",
    "model_not_found": "NOT_FOUND",
}

DEFAULT_TYPE: dict[int, str] = {
    400: "invalid_request_error",
    401: "authentication_error",
    403: "authorization_error",
    404: "not_found",
    405: "invalid_request_error",
    409: "conflict",
    412: "precondition_error",
    413: "invalid_request_error",
    415: "invalid_request_error",
    422: "invalid_request_error",
    429: "rate_limit_error",
    500: "internal_error",
    502: "upstream_error",
    503: "unavailable_error",
    504: "upstream_error",
}

DEFAULT_CODE: dict[int, str] = {
    400: "INVALID_ARGUMENT",
    401: "UNAUTHENTICATED",
    403: "PERMISSION_DENIED",
    404: "NOT_FOUND",
    405: "INVALID_ARGUMENT",
    409: "CONFLICT",
    412: "PRECONDITION_FAILED",
    413: "PAYLOAD_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
    422: "INVALID_ARGUMENT",
    429: "RATE_LIMITED",
    500: "INTERNAL_ERROR",
    502: "UPSTREAM_UNAVAILABLE",
    503: "SERVICE_UNAVAILABLE",
    504: "UPSTREAM_TIMEOUT",
}


def _trace_id(request: Request) -> str:
    tid = (
        request.headers.get("X-Trace-Id")
        or getattr(request.state, "trace_id", None)
        or get_trace_id()
    )
    if not tid:
        tid = "tr_" + uuid.uuid4().hex[:16]
    request.state.trace_id = tid
    return tid


def _normalize_error(status: int, payload: Any) -> tuple[str, str, str, list[dict[str, Any]]]:
    """从任意历史错误体提取 (message, error_type, error_code, details)。"""
    message = ""
    err_type = DEFAULT_TYPE.get(status, "internal_error")
    err_code = DEFAULT_CODE.get(status, "INTERNAL_ERROR")
    details: list[dict[str, Any]] = []

    if isinstance(payload, dict):
        err = payload.get("error")
        detail = payload.get("detail")
        if isinstance(err, dict):
            raw_code = err.get("code") or err.get("type")
            message = str(err.get("message") or err.get("detail") or "")
            err_type = str(err.get("type") or err_type)
            if isinstance(raw_code, str):
                err_code = LEGACY_CODE_MAP.get(raw_code, raw_code.upper() if raw_code.isupper() else DEFAULT_CODE.get(status, "INTERNAL_ERROR"))
            elif isinstance(raw_code, int):
                err_code = next((k for k, v in ERROR_CODES.items() if v == raw_code), DEFAULT_CODE.get(status, "INTERNAL_ERROR"))
        elif isinstance(err, str):
            message = err
        elif isinstance(detail, list):
            # FastAPI RequestValidationError
            for item in detail:
                if not isinstance(item, dict):
                    continue
                loc = item.get("loc") or []
                details.append({
                    "field": ".".join(str(x) for x in loc if x != "body"),
                    "reason": str(item.get("type", "invalid_value")),
                    "message": str(item.get("msg", "invalid")),
                })
            message = "请求参数校验失败"
            err_code = "INVALID_ARGUMENT"
            err_type = "invalid_request_error"
            status = 422
        elif isinstance(detail, dict):
            message = str(detail.get("message") or "")
            raw_code = detail.get("code")
            if isinstance(raw_code, str):
                err_code = LEGACY_CODE_MAP.get(raw_code, raw_code.upper() if raw_code.isupper() else err_code)
        elif isinstance(detail, str):
            message = detail
        elif isinstance(payload.get("message"), str):
            message = payload["message"]
        if isinstance(payload.get("details"), list):
            details = payload["details"]
    elif isinstance(payload, str) and payload.strip():
        message = payload.strip()

    if not message:
        message = DEFAULT_CODE.get(status, "INTERNAL_ERROR").replace("_", " ").capitalize()
    # 禁止堆栈外泄：截断超长/多行异常文本
    if status >= 500:
        message = DEFAULT_CODE.get(status, "INTERNAL_ERROR").replace("_", " ").capitalize()
        details = []
    if len(message) > 500:
        message = message[:500]
    if err_code not in ERROR_CODES:
        err_code = DEFAULT_CODE.get(status, "INTERNAL_ERROR")
    return message, err_type, err_code, details


def error_envelope(status: int, payload: Any, trace_id: str) -> JSONResponse:
    message, err_type, err_code, details = _normalize_error(status, payload)
    body = {
        "code": ERROR_CODES[err_code],
        "message": message,
        "error": {"type": err_type, "code": err_code, "details": details},
        "data": None,
        "trace_id": trace_id,
    }
    return JSONResponse(status_code=status, content=body, headers={"X-Trace-Id": trace_id})


def success_envelope(data: Any, trace_id: str) -> JSONResponse:
    return JSONResponse(
        status_code=200,
        content={"code": 0, "message": "ok", "data": data, "trace_id": trace_id},
        headers={"X-Trace-Id": trace_id},
    )


PROTOCOL_NATIVE_PREFIXES: tuple[str, ...] = ("/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank")


def is_protocol_native(path: str) -> bool:
    """协议兼容层（OpenAI 入口）按请求路径显式豁免管理面包络。"""
    return any(path == p or path.startswith(p + "/") for p in PROTOCOL_NATIVE_PREFIXES)


async def _envelope_middleware(request: Request, call_next):
    trace_id = _trace_id(request)
    trace_token = trace_id_var.set(trace_id)
    try:
        response = await call_next(request)
    finally:
        trace_id_var.reset(trace_token)
    response.headers["X-Trace-Id"] = trace_id
    if getattr(request.state, "span_id", None):
        response.headers["X-Span-Id"] = request.state.span_id
    content_type = response.headers.get("content-type", "")
    if "application/json" not in content_type or response.status_code == 204:
        return response
    body = getattr(response, "body", None)
    if not body:
        return response
    try:
        raw = json.loads(body.decode("utf-8"))
    except Exception:
        return response
    if isinstance(raw, dict) and {"code", "message", "data", "trace_id"}.issubset(raw.keys()):
        return response
    if is_protocol_native(request.url.path):
        return response
    if response.status_code >= 400:
        return error_envelope(response.status_code, raw, trace_id)
    return success_envelope(raw, trace_id)


def install_api_envelope(app: FastAPI) -> None:
    """统一异常处理器 + 请求级 trace 上下文；响应包络由 @app.middleware 完成。

    注意：FastAPI 的 @app.middleware("http") 追加到 user_middleware 末尾，
    构建中间件栈时位于最内层；因此应在 install_fastapi_trace_middleware 之前调用。
    """

    @app.exception_handler(RequestValidationError)
    async def _validation_handler(request: Request, exc: RequestValidationError):
        # 保留 FastAPI 标准 422 状态码（参数校验失败），错误体归一为统一包络
        return error_envelope(422, {"detail": exc.errors()}, _trace_id(request))

    @app.exception_handler(StarletteHTTPException)
    async def _http_exception_handler(request: Request, exc: StarletteHTTPException):
        return error_envelope(exc.status_code, {"detail": exc.detail}, _trace_id(request))

    @app.exception_handler(Exception)
    async def _unhandled_handler(request: Request, exc: Exception):
        # 不返回 str(exc)，避免堆栈/内部路径泄露
        return error_envelope(500, None, _trace_id(request))

    if not getattr(app, "_aicoding_envelope_installed", False):
        from starlette.middleware.base import BaseHTTPMiddleware
        app.user_middleware.append(Middleware(BaseHTTPMiddleware, dispatch=_envelope_middleware))
        app._aicoding_envelope_installed = True
