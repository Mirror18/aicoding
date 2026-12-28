package com.aicoding.gateway;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.data.redis.core.ReactiveRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;

/**
 * 边缘鉴权 + 真实限流头 + Trace 头 + 幂等检查（见 docs/api-conventions.md §4/§5）。
 * 平台鉴权只在本网关与 auth-service；层内不自建 JWT/RBAC。
 */
@Component
public class IdentityHeaderFilter implements GlobalFilter, Ordered {
    private final SecretKey key;
    private final ReactiveRedisTemplate<String, String> redis;
    private final GatewayIdempotencyService idempotency;
    private final boolean authEnabled;
    private final boolean normalizationEnabled;
    private final int replenishRate;
    private final int burstCapacity;

    public IdentityHeaderFilter(
            @Value("${aicoding.jwt-secret}") String secret,
            ReactiveRedisTemplate<String, String> redis,
            GatewayIdempotencyService idempotency,
            @Value("${aicoding.gateway.auth-enabled:true}") boolean authEnabled,
            @Value("${aicoding.gateway.normalization.enabled:true}") boolean normalizationEnabled,
            @Value("${aicoding.gateway.rate-limit.replenish-rate:600}") int replenishRate,
            @Value("${aicoding.gateway.rate-limit.burst-capacity:1200}") int burstCapacity) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.redis = redis;
        this.idempotency = idempotency;
        this.authEnabled = authEnabled;
        this.normalizationEnabled = normalizationEnabled;
        this.replenishRate = replenishRate;
        this.burstCapacity = burstCapacity;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        String path = req.getPath().value();
        String traceId = GatewayContract.traceId(req.getHeaders().getFirst("X-Trace-Id"));
        String requestId = req.getHeaders().getFirst("X-Request-Id");
        if (requestId == null || requestId.isBlank()) requestId = traceId;
        String traceparent = GatewayContract.traceparent(req.getHeaders().getFirst("traceparent"), traceId);

        resp.getHeaders().set("X-Trace-Id", traceId);
        resp.getHeaders().set("X-Request-Id", requestId);
        if (traceparent != null) resp.getHeaders().set("traceparent", traceparent);
        resp.getHeaders().set("X-RateLimit-Limit", String.valueOf(burstCapacity));
        resp.getHeaders().set("X-RateLimit-Reset", String.valueOf(java.time.Instant.now().plusSeconds(60).getEpochSecond()));

        // 真实令牌桶剩余量（与 RequestRateLimiter 共用的用户/IP key）
        String client = req.getHeaders().getFirst("X-User-Id");
        if (client == null || client.isBlank()) client = req.getRemoteAddress() != null
                ? req.getRemoteAddress().getAddress().getHostAddress() : "unknown";
        String bucketKey = "aicoding:rl:" + client;
        return redis.opsForValue().get(bucketKey).defaultIfEmpty(String.valueOf(burstCapacity))
                .flatMap(remaining -> {
                    int left;
                    try { left = Math.max(0, Integer.parseInt(remaining) - 1); }
                    catch (NumberFormatException e) { left = burstCapacity - 1; }
                    resp.getHeaders().set("X-RateLimit-Remaining", String.valueOf(left));
                    return proceed(exchange, chain, path, traceId, traceparent);
                });
    }

    private Mono<Void> proceed(ServerWebExchange exchange, GatewayFilterChain chain, String path,
                               String traceId, String traceparent) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        boolean isAuthPath = path.startsWith("/auth/") || path.startsWith("/oauth2/")
                || path.equals("/userinfo") || path.startsWith("/.well-known/")
                || path.equals("/healthz") || path.startsWith("/actuator/");
        Claims claims = parseJwt(req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION));
        boolean isDataPlane = path.startsWith("/v1/") || path.startsWith("/api/l1/");
        if (authEnabled && !isAuthPath && claims == null && !(isDataPlane && hasApiKey(req))) {
            resp.getHeaders().set("Retry-After", "60");
            return writeJson(resp, HttpStatus.UNAUTHORIZED,
                    GatewayContract.errorBody(401, "UNAUTHENTICATED", "未认证或凭据无效", traceId), traceId);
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

        final String resolvedTenant = tenant;
        String idempotencyKey = req.getHeaders().getFirst("Idempotency-Key");
        if (normalizationEnabled && "POST".equalsIgnoreCase(req.getMethod().name())
                && idempotencyKey != null && !idempotencyKey.isBlank() && !GatewayContract.isProtocolNative(path)) {
            return req.getBody().reduce(new byte[0], (acc, buf) -> {
                        byte[] chunk = new byte[buf.readableByteCount()];
                        buf.read(chunk);
                        DataBufferUtils.release(buf);
                        byte[] merged = java.util.Arrays.copyOf(acc, acc.length + chunk.length);
                        System.arraycopy(chunk, 0, merged, acc.length, chunk.length);
                        return merged;
                    }).flatMap(bodyBytes -> {
                        String body = new String(bodyBytes, StandardCharsets.UTF_8);
                        return idempotency.check(resolvedTenant, idempotencyKey.trim(), path, GatewayIdempotencyService.sha256(body))
                                .flatMap(cached -> {
                                    if (!cached.hash().equals(GatewayIdempotencyService.sha256(body))) {
                                        return GatewayIdempotencyService.conflict(resp, traceId);
                                    }
                                    byte[] bytes = GatewayContract.normalizeEnvelope(cached.body(), traceId)
                                            .getBytes(StandardCharsets.UTF_8);
                                    resp.setStatusCode(GatewayContract.statusOf(cached.status()));
                                    resp.getHeaders().setContentType(MediaType.APPLICATION_JSON);
                                    resp.getHeaders().set("X-Trace-Id", traceId);
                                    resp.getHeaders().set("X-Idempotent-Replay", "true");
                                    resp.getHeaders().setContentLength(bytes.length);
                                    return resp.writeWith(Mono.just(resp.bufferFactory().wrap(bytes)));
                                })
                                .switchIfEmpty(Mono.defer(() -> chain.filter(next)));
                    });
        }
        return chain.filter(next);
    }

    private Claims parseJwt(String bearer) {
        if (bearer == null || !bearer.startsWith("Bearer ")) return null;
        try {
            return Jwts.parser().verifyWith(key).build().parseSignedClaims(bearer.substring(7)).getPayload();
        } catch (Exception ignored) {
            return null;
        }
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
