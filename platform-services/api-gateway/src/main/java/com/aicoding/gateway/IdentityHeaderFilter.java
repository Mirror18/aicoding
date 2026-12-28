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

/** 边缘鉴权：验 JWT、剥外部伪造身份头、按 JWT 注入可信 X-User-Id/X-Tenant-Id/X-Roles；透传 X-Trace-Id。 */
@Component
public class IdentityHeaderFilter implements GlobalFilter, Ordered {
    private final SecretKey key;
    private final boolean authEnabled;

    public IdentityHeaderFilter(@Value("${aicoding.jwt-secret}") String secret,
                                @Value("${aicoding.gateway.auth-enabled:false}") boolean authEnabled) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.authEnabled = authEnabled;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        String path = req.getPath().value();
        // 认证端点与透传 OIDC 流程不拦截
        boolean isAuthPath = path.startsWith("/auth/") || path.startsWith("/oauth2/")
                || path.equals("/userinfo") || path.startsWith("/.well-known/");
        String bearer = req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        Claims claims = null;
        if (bearer != null && bearer.startsWith("Bearer ")) {
            try {
                claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(bearer.substring(7)).getPayload();
            } catch (Exception ignored) { }
        }
        if (authEnabled && !isAuthPath && claims == null && !path.startsWith("/v1/")) {
            exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return exchange.getResponse().setComplete();
        }
        // 去除外部传入的身份头（置空覆盖），防止伪造
        List<String> strip = List.of("X-User-Id", "X-Tenant-Id", "X-Roles");
        var mutated = req.mutate();
        strip.forEach(h -> mutated.header(h, ""));
        if (claims != null) {
            mutated.header("X-User-Id", String.valueOf(claims.getSubject()));
            mutated.header("X-Tenant-Id", String.valueOf(claims.getOrDefault("tenant_id", "default")));
            Object roles = claims.get("roles");
            mutated.header("X-Roles", roles instanceof List<?> l ? String.join(",", l.stream().map(String::valueOf).toList()) : "");
        }
        String traceId = req.getHeaders().getFirst("X-Trace-Id");
        if (traceId == null || traceId.isBlank()) {
            traceId = "tr_" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        }
        mutated.header("X-Trace-Id", traceId);
        exchange.getResponse().getHeaders().set("X-Trace-Id", traceId);
        return chain.filter(exchange.mutate().request(mutated.build()).build());
    }

    @Override public int getOrder() { return Ordered.HIGHEST_PRECEDENCE + 10; }
}
