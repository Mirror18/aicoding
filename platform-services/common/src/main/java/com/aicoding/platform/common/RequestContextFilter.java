package com.aicoding.platform.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

/**
 * 从网关注入的可信头解析调用者身份与链路 ID，写入 MDC 与 RequestContext。
 * 直接访问下游服务（绕过网关）时按配置决定是否允许无身份头请求。
 */
@Component("aicodingRequestContextFilter")
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class RequestContextFilter extends OncePerRequestFilter {
    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String traceId = firstNonBlank(request.getHeader("X-Trace-Id"),
                request.getHeader("traceparent"));
        if (traceId == null) {
            traceId = "tr_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        }
        String user = nullOrBlank(request.getHeader("X-User-Id"));
        String tenant = nullOrBlank(request.getHeader("X-Tenant-Id"));
        List<String> roles = parseRoles(request.getHeader("X-Roles"));
        RequestContext.set(user, tenant, roles, traceId);
        MDC.put("trace_id", traceId);
        response.setHeader("X-Trace-Id", traceId);
        try {
            chain.doFilter(request, response);
        } finally {
            RequestContext.clear();
            MDC.remove("trace_id");
        }
    }

    private static String firstNonBlank(String a, String b) {
        if (a != null && !a.isBlank()) return a.trim();
        if (b != null && !b.isBlank()) {
            String[] parts = b.split("-");
            return parts.length >= 3 ? parts[1] : b.trim();
        }
        return null;
    }

    private static String nullOrBlank(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private static List<String> parseRoles(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        return java.util.Arrays.stream(raw.split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    /** 供测试/内部调用设置 RequestContext 的辅助方法。 */
    public static void setForTest(String user, String tenant, List<String> roles, String traceId) {
        RequestContext.set(user, tenant, roles, traceId);
        MDC.put("trace_id", traceId);
    }

    public static void clearForTest() {
        RequestContext.clear();
        MDC.remove("trace_id");
    }

    /** 从请求头构造用于测试的 JWT 中性身份头值。 */
    public static String encodeRoles(List<String> roles) {
        return String.join(",", roles);
    }
}
