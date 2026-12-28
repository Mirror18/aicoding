package com.aicoding.gateway;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.List;

/** 边缘鉴权 + 限流响应头：验 JWT、剥外部伪造身份头、注入可信身份与 X-Trace-Id、暴露 X-RateLimit-*。 */
@Component
public class IdentityHeaderFilter implements GlobalFilter, Ordered {
    private final SecretKey key;
    private final boolean authEnabled;
    private final int replenishRate;
    private final int burstCapacity;

    public IdentityHeaderFilter(@Value("${aicoding.jwt-secret}") String secret,
                                @Value("${aicoding.gateway.auth-enabled:false}") boolean authEnabled,
                                @Value("${aicoding.gateway.rate-limit.replenish-rate:600}") int replenishRate,
                                @Value("${aicoding.gateway.rate-limit.burst-capacity:1200}") int burstCapacity) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.authEnabled = authEnabled;
        this.replenishRate = replenishRate;
        this.burstCapacity = burstCapacity;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        String path = req.getPath().value();
        resp.getHeaders().set("X-RateLimit-Limit", String.valueOf(burstCapacity));
        resp.getHeaders().set("X-RateLimit-Reset", String.valueOf(java.time.Instant.now().plusSeconds(60).getEpochSecond()));
        // 认证端点与透传 OIDC 流程不拦截
        boolean isAuthPath = path.startsWith("/auth/") || path.startsWith("/oauth2/")
                || path.equals("/userinfo") || path.startsWith("/.well-known/")
                || path.equals("/healthz") || path.startsWith("/actuator/");
        String bearer = req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        Claims claims = null;
        if (bearer != null && bearer.startsWith("Bearer ")) {
            try {
                claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(bearer.substring(7)).getPayload();
            } catch (Exception ignored) { }
        }
        // 数据面（/v1/**）允许 L1 API Key（sk-aic-*）直连；其余非认证路径必须携带有效登录 JWT
        boolean isDataPlane = path.startsWith("/v1/");
        if (authEnabled && !isAuthPath && claims == null && !(isDataPlane && hasApiKey(req))) {
            resp.setStatusCode(HttpStatus.UNAUTHORIZED);
            resp.getHeaders().setContentType(org.springframework.http.MediaType.APPLICATION_JSON);
            return resp.writeWith(
                    reactor.core.publisher.Mono.just(resp.bufferFactory()
                            .wrap("{\"code\":40100,\"message\":\"未认证或凭据无效\",\"error\":{\"type\":\"authentication_error\",\"code\":\"UNAUTHENTICATED\",\"details\":[]},\"data\":null}"
                                    .getBytes(java.nio.charset.StandardCharsets.UTF_8))));
        }
        // 去除外部传入的身份头（置空覆盖），防止伪造
        List<String> strip = List.of("X-User-Id", "X-Tenant-Id", "X-Roles");
        var mutated = req.mutate();
        strip.forEach(h -> mutated.header(h, ""));
        if (claims != null) {
            String user = String.valueOf(claims.getSubject());
            mutated.header("X-User-Id", user);
            mutated.header("X-Tenant-Id", String.valueOf(claims.getOrDefault("tenant_id", "default")));
            Object roles = claims.get("roles");
            mutated.header("X-Roles", roles instanceof List<?> l ? String.join(",", l.stream().map(String::valueOf).toList()) : "");
            resp.getHeaders().set("X-RateLimit-Remaining", String.valueOf(burstCapacity - 1));
        } else {
            resp.getHeaders().set("X-RateLimit-Remaining", String.valueOf(burstCapacity));
        }
        String traceId = req.getHeaders().getFirst("X-Trace-Id");
        if (traceId == null || traceId.isBlank()) {
            traceId = "tr_" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        }
        mutated.header("X-Trace-Id", traceId);
        resp.getHeaders().set("X-Trace-Id", traceId);
        return chain.filter(exchange.mutate().request(mutated.build()).build());
    }

    private static boolean hasApiKey(org.springframework.http.server.reactive.ServerHttpRequest req) {
        String h = req.getHeaders().getFirst("X-API-Key");
        String auth = req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        return (h != null && h.startsWith("sk-aic-"))
                || (auth != null && auth.startsWith("Bearer sk-aic-"));
    }

    @Override public int getOrder() { return Ordered.HIGHEST_PRECEDENCE + 10; }
}
