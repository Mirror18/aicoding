package com.aicoding.platform.common;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 幂等键过滤器：创建类 POST 支持 Idempotency-Key 头，防止重试重复建单。
 * 单进程内存缓存（TTL 10 分钟）；重复 key 且请求路径不同返回 40903 IDEMPOTENCY_CONFLICT。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 30)
public class IdempotencyFilter extends OncePerRequestFilter {
    private static final long TTL_MS = 10 * 60 * 1000L;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    private record Cached(String path, long expiresAt) {}

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String key = request.getHeader("Idempotency-Key");
        if (key == null || key.isBlank() || !"POST".equalsIgnoreCase(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }
        String tenant = RequestContext.tenantId();
        String composite = tenant + ":" + key.trim();
        String path = request.getRequestURI();
        long now = System.currentTimeMillis();
        Cached existing = cache.get(composite);
        if (existing != null && existing.expiresAt() > now) {
            if (!existing.path().equals(path)) {
                response.setStatus(409);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"code\":40903,\"message\":\"幂等键复用但目标路径不同\","
                        + "\"error\":{\"type\":\"conflict\",\"code\":\"IDEMPOTENCY_CONFLICT\",\"details\":[]},"
                        + "\"data\":null,\"trace_id\":\"" + RequestContext.traceId() + "\"}");
                return;
            }
            response.setHeader("X-Idempotent-Replay", "true");
        } else {
            cache.put(composite, new Cached(path, now + TTL_MS));
            if (cache.size() > 10000) {
                cache.entrySet().removeIf(e -> e.getValue().expiresAt() <= now);
            }
        }
        chain.doFilter(request, response);
    }
}
