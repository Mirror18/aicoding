"""统一响应增强中间件：GZip 压缩、ETag/304 条件请求、fields 部分响应。

以独立 ASGI 中间件实现，装在 envelope 之外，按请求路径与 Accept-Encoding 生效。
"""
from __future__ import annotations

import gzip
import hashlib
import json
import uuid
from typing import Any

try:
    from fastapi import FastAPI
except ImportError:  # L5 标准库环境
    FastAPI = None  # type: ignore


class ResponseEnhancementsASGI:
    """仅对 GET 请求启用 GZip / ETag / fields：
    为避免任何 ASGI 中间件对请求体/响应流的干扰，直接加在 FastAPI 内部的
    BaseHTTPMiddleware 之外，且仅关心响应头与 GET 响应体缓存。
    """
    def __init__(self, app, **_kwargs):
        self.app = app
        self.state = getattr(app, "state", None)

    def __getattr__(self, name):
        return getattr(self.app, name)

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        headers_in = dict(scope.get("headers") or [])
        accept_encoding = headers_in.get(b"accept-encoding", b"").decode().lower()
        wants_gzip = "gzip" in accept_encoding
        if_none_match = headers_in.get(b"if-none-match")
        query = scope.get("query_string", b"").decode()
        fields: set[str] | None = None
        if "fields=" in query:
            raw_fields = next((q.split("=", 1)[1] for q in query.split("&") if q.startswith("fields=")), "")
            fields = {f.strip() for f in raw_fields.split(",") if f.strip()}

        status_code = 200
        resp_headers: list[tuple[bytes, bytes]] = []
        body_parts: list[bytes] = []
        is_json = False
        is_stream = False
        method = scope.get("method", "GET").upper()
        can_buffer = method in ("GET", "HEAD")

        async def wrapped_send(message):
            nonlocal status_code, resp_headers, is_json, is_stream
            if message["type"] == "http.response.start":
                status_code = message["status"]
                hdrs = dict(message.get("headers") or [])
                ct = hdrs.get(b"content-type", b"").decode()
                is_json = "application/json" in ct
                is_stream = "text/event-stream" in ct
                resp_headers = list(hdrs.items())
                await send({"type": "http.response.start", "status": status_code, "headers": resp_headers})
                return
            if message["type"] == "http.response.body" and can_buffer and is_json and not is_stream:
                body_parts.append(message.get("body", b""))
                if not message.get("more_body", False):
                    raw = b"".join(body_parts)
                    payload = None
                    try:
                        payload = json.loads(raw.decode("utf-8"))
                    except Exception:
                        pass
                    if payload is not None and fields:
                        # 对统一包络的 data 对象做字段裁剪
                        if isinstance(payload, dict) and isinstance(payload.get("data"), dict):
                            payload["data"] = {k: v for k, v in payload["data"].items() if k in fields}
                        elif isinstance(payload, dict):
                            payload = {k: v for k, v in payload.items() if k in fields}
                        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                    if status_code >= 400:
                        body = raw
                        try:
                            err_raw = json.loads(body.decode("utf-8"))
                        except Exception:
                            err_raw = None
                        if err_raw is not None:
                            wrapped = json.loads(error_envelope(status_code, err_raw, "").body.decode("utf-8"))
                            body = json.dumps(wrapped, ensure_ascii=False).encode("utf-8")
                        hdrs = dict(resp_headers)
                        hdrs[b"content-length"] = str(len(body)).encode()
                        await send({"type": "http.response.start", "status": status_code, "headers": list(hdrs.items())})
                        await send({"type": "http.response.body", "body": body, "more_body": False})
                        return
                    if payload is not None and status_code == 200:
                        etag = '"' + hashlib.sha256(raw).hexdigest()[:24] + '"'
                        hdrs = dict(resp_headers)
                        hdrs[b"etag"] = etag.encode()
                        if if_none_match and if_none_match.decode().strip() == etag:
                            await send({"type": "http.response.start", "status": 304, "headers": list(hdrs.items())})
                            await send({"type": "http.response.body", "body": b"", "more_body": False})
                            return
                        if wants_gzip and len(raw) >= 1024:
                            raw = gzip.compress(raw, compresslevel=6)
                            hdrs[b"content-encoding"] = b"gzip"
                            hdrs[b"vary"] = b"Accept-Encoding"
                        hdrs[b"content-length"] = str(len(raw)).encode()
                        await send({"type": "http.response.start", "status": status_code, "headers": list(hdrs.items())})
                        await send({"type": "http.response.body", "body": raw, "more_body": False})
                        return
                    await send({"type": "http.response.body", "body": raw, "more_body": False})
                    return
                await send(message)
                return
            await send(message)

        await self.app(scope, wrapped_send, send)


from starlette.middleware import Middleware
from starlette.middleware.base import BaseHTTPMiddleware


async def _enhance_http_middleware(request, call_next):
    """FastAPI http 中间件：为 GET JSON 响应补 ETag/304/GZip/fields。"""
    import gzip, hashlib
    response = await call_next(request)
    if request.method.upper() not in ("GET", "HEAD"):
        return response
    ct = response.headers.get("content-type", "")
    if "application/json" not in ct or response.status_code != 200:
        return response
    body = getattr(response, "body", None)
    if body is None:
        return response
    fields_param = request.query_params.get("fields")
    payload = None
    try:
        payload = json.loads(body.decode("utf-8"))
    except Exception:
        return response
    if fields_param and isinstance(payload, dict):
        fields = {f.strip() for f in fields_param.split(",") if f.strip()}
        if isinstance(payload.get("data"), dict):
            payload["data"] = {k: v for k, v in payload["data"].items() if k in fields}
        else:
            payload = {k: v for k, v in payload.items() if k in fields}
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    etag = '"' + hashlib.sha256(body).hexdigest()[:24] + '"'
    response.headers["ETag"] = etag
    if request.headers.get("if-none-match", "").strip() == etag:
        from fastapi.responses import Response
        return Response(status_code=304, headers={"ETag": etag})
    if "gzip" in request.headers.get("accept-encoding", "").lower() and len(body) >= 1024:
        body = gzip.compress(body, compresslevel=6)
        response.headers["Content-Encoding"] = "gzip"
        response.headers["Vary"] = "Accept-Encoding"
    response.headers["Content-Length"] = str(len(body))
    from fastapi.responses import Response
    return Response(content=body, status_code=response.status_code, headers=dict(response.headers), media_type=ct)


def install_response_enhancements(app: FastAPI) -> None:
    """安装 GZip / ETag / fields 增强（http 中间件，位于 envelope 之前）。"""
    if not getattr(app, "_aicoding_enhancements", False):
        app.user_middleware.append(Middleware(BaseHTTPMiddleware, dispatch=_enhance_http_middleware))
        app._aicoding_enhancements = True
