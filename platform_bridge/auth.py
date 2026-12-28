"""FastAPI 统一鉴权依赖：校验网关注入的可信身份头与角色/租户。"""
from __future__ import annotations

import os
from dataclasses import dataclass

from fastapi import HTTPException, Request


@dataclass(frozen=True)
class Principal:
    user_id: str | None
    tenant_id: str
    roles: tuple[str, ...]

    def is_admin(self) -> bool:
        return "admin" in self.roles

    def require_roles(self, *allowed: str) -> None:
        if self.is_admin():
            return
        if not any(r in self.roles for r in allowed):
            raise HTTPException(status_code=403, detail={
                "message": "需要以下角色之一: " + ",".join(allowed),
                "type": "authorization_error", "code": "PERMISSION_DENIED",
            })

    def require_tenant(self, resource_tenant: str | None) -> None:
        if not resource_tenant or (not self.is_admin() and self.tenant_id != resource_tenant):
            raise HTTPException(status_code=403, detail={
                "message": "无权访问该租户资源",
                "type": "authorization_error", "code": "TENANT_MISMATCH",
            })


def auth_enabled() -> bool:
    return os.environ.get("AUTH_ENABLED", "true").lower() != "false"


def get_principal(request: Request) -> Principal:
    """从网关注入头解析身份；AUTH_ENABLED=false 仅用于本地单测。"""
    user = request.headers.get("X-User-Id") or None
    tenant = request.headers.get("X-Tenant-Id") or "default"
    raw_roles = request.headers.get("X-Roles") or ""
    roles = tuple(r.strip() for r in raw_roles.split(",") if r.strip())
    if auth_enabled() and not user:
        raise HTTPException(status_code=401, detail={
            "message": "未认证或凭据无效",
            "type": "authentication_error", "code": "UNAUTHENTICATED",
        })
    return Principal(user_id=user, tenant_id=tenant, roles=roles)
