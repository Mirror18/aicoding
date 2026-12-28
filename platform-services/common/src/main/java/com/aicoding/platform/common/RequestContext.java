package com.aicoding.platform.common;

import java.util.List;

/** 当前请求的身份与链路上下文（由 RequestContextFilter 填充，线程局部）。 */
public final class RequestContext {
    private static final ThreadLocal<Context> HOLDER = new ThreadLocal<>();

    private record Context(String user, String tenant, List<String> roles, String traceId) {}

    private RequestContext() {}

    public static void set(String user, String tenant, List<String> roles, String traceId) {
        HOLDER.set(new Context(user, tenant, roles == null ? List.of() : List.copyOf(roles), traceId));
    }

    public static void clear() {
        HOLDER.remove();
    }

    public static String traceId() {
        Context c = HOLDER.get();
        return c == null ? "tr_unknown" : c.traceId();
    }

    public static String userId() {
        Context c = HOLDER.get();
        return c == null ? null : c.user();
    }

    public static String tenantId() {
        Context c = HOLDER.get();
        return c == null || c.tenant() == null ? "default" : c.tenant();
    }

    public static List<String> roles() {
        Context c = HOLDER.get();
        return c == null ? List.of() : c.roles();
    }

    public static boolean isAdmin() {
        return roles().contains("admin");
    }

    /** 校验对象级租户授权：非 admin 必须与调用者租户一致。 */
    public static void requireTenant(String resourceTenant) {
        if (resourceTenant == null || resourceTenant.isBlank()
                || (!isAdmin() && !tenantId().equals(resourceTenant))) {
            throw new ApiException(403, "authorization_error", "TENANT_MISMATCH",
                    "无权访问该租户资源");
        }
    }

    /** 校验调用者具备指定角色之一（admin 始终放行）。 */
    public static void requireRole(String... allowed) {
        if (isAdmin()) return;
        List<String> roles = roles();
        for (String r : allowed) {
            if (roles.contains(r)) return;
        }
        throw new ApiException(403, "authorization_error", "PERMISSION_DENIED",
                "需要以下角色之一: " + String.join(",", allowed));
    }
}
