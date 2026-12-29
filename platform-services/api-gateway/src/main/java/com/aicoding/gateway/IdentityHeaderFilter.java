package com.aicoding.gateway;

import io.jsonwebtoken.Claims;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.cloud.context.config.annotation.RefreshScope;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;

/**
 * 边缘鉴权 + 真实限流头 + Trace 头 + 幂等检查（见 docs/api-conventions.md §4/§5）。
 * 平台鉴权只在本网关与 auth-service；层内不自建 JWT/RBAC。
 */
@Component
@RefreshScope
public class IdentityHeaderFilter implements GlobalFilter, Ordered {
    private final GatewayTokenVerifier tokenVerifier;
    private final GatewayIdempotencyInterceptor idempotency;
    private final boolean authEnabled;

    public IdentityHeaderFilter(
            GatewayTokenVerifier tokenVerifier,
            GatewayIdempotencyInterceptor idempotency,
            @Value("${aicoding.gateway.auth-enabled:true}") boolean authEnabled) {
        this.tokenVerifier = tokenVerifier;
        this.idempotency = idempotency;
        this.authEnabled = authEnabled;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        String path = req.getPath().value();
        String traceId = GatewayTrace.traceId(req.getHeaders().getFirst("X-Trace-Id"));
        String requestId = req.getHeaders().getFirst("X-Request-Id");
        if (requestId == null || requestId.isBlank()) requestId = traceId;
        String traceparent = GatewayTrace.traceparent(req.getHeaders().getFirst("traceparent"), traceId);

        resp.getHeaders().set("X-Trace-Id", traceId);
        resp.getHeaders().set("X-Request-Id", requestId);
        if (traceparent != null) resp.getHeaders().set("traceparent", traceparent);
        return proceed(exchange, chain, path, traceId, traceparent);
    }

    private Mono<Void> proceed(ServerWebExchange exchange, GatewayFilterChain chain, String path,
                               String traceId, String traceparent) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        boolean isAuthPath = path.startsWith("/auth/") || path.startsWith("/oauth2/")
                || path.equals("/userinfo") || path.startsWith("/.well-known/")
                || path.equals("/healthz") || path.startsWith("/actuator/");
        Claims claims = tokenVerifier.parseBearer(req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION));
        boolean isDataPlane = path.startsWith("/v1/") || path.startsWith("/api/l1/");
        if (authEnabled && !isAuthPath && claims == null && !(isDataPlane && hasApiKey(req))) {
            resp.getHeaders().set("Retry-After", "60");
            return writeJson(resp, HttpStatus.UNAUTHORIZED,
                    GatewayEnvelope.errorBody(401, "UNAUTHENTICATED", "未认证或凭据无效", traceId), traceId);
        }
        // 剥离外部伪造身份头，注入可信身份
        var mutated = req.mutate();
        for (String h : new String[]{"X-User-Id", "X-Tenant-Id", "X-Roles"}) mutated.header(h, "");
        String tenant = "default";
        if (claims != null) {
            mutated.header("X-User-Id", String.valueOf(claims.getSubject()));
            tenant = String.valueOf(claims.getOrDefault("tenant_id", "default"));
            mutated.header("X-Tenant-Id", tenant);
            Object roles = claims.get("roles");
            mutated.header("X-Roles", roles instanceof java.util.List<?> l
                    ? String.join(",", l.stream().map(String::valueOf).toList()) : "");
        }
        mutated.header("X-Trace-Id", traceId);
        if (traceparent != null) mutated.header("traceparent", traceparent);
        ServerWebExchange next = exchange.mutate().request(mutated.build()).build();
        return idempotency.intercept(exchange, next, path, traceId, tenant, chain);
    }

    private static Mono<Void> writeJson(ServerHttpResponse resp, HttpStatus status, String body, String traceId) {
        resp.setStatusCode(status);
        resp.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        resp.getHeaders().set("X-Trace-Id", traceId);
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        resp.getHeaders().setContentLength(bytes.length);
        return resp.writeWith(Mono.just(resp.bufferFactory().wrap(bytes)));
    }

    private static boolean hasApiKey(org.springframework.http.server.reactive.ServerHttpRequest req) {
        String h = req.getHeaders().getFirst("X-API-Key");
        String auth = req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        return (h != null && h.startsWith("sk-aic-")) || (auth != null && auth.startsWith("Bearer sk-aic-"));
    }

    @Override public int getOrder() { return Ordered.HIGHEST_PRECEDENCE + 10; }
}
