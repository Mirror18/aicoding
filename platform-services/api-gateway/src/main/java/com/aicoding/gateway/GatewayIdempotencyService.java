package com.aicoding.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.data.redis.core.ReactiveRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.cloud.context.config.annotation.RefreshScope;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Map;

/**
 * 网关持久化幂等：以 Redis 保存 (tenant, key, path, request_hash) -> 首响，
 * 同键同参重放返回首响，同键改参返回 40903 IDEMPOTENCY_CONFLICT（多实例共享）。
 */
@Service
@RefreshScope
public class GatewayIdempotencyService {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String PREFIX = "aicoding:idem:";

    private final ReactiveRedisTemplate<String, String> redis;
    private final boolean enabled;
    /** 幂等响应 TTL：取自 Nacos aicoding.gateway.idempotency.ttl-seconds（默认 3600s）。 */
    private final Duration ttl;

    public GatewayIdempotencyService(ReactiveRedisTemplate<String, String> redis,
                                     @Value("${aicoding.gateway.idempotency.enabled:true}") boolean enabled,
                                     @Value("${aicoding.gateway.idempotency.ttl-seconds:3600}") long ttlSeconds) {
        this.redis = redis;
        this.enabled = enabled;
        this.ttl = Duration.ofSeconds(ttlSeconds > 0 ? ttlSeconds : 3600);
    }

    public record Cached(int status, String body, String hash) {}

    public Mono<Cached> check(String tenant, String key, String path, String requestHash) {
        if (!enabled) return Mono.empty();
        return redis.opsForHash().get(recordKey(tenant, key), "v")
                .flatMap(raw -> Mono.fromCallable(() -> {
                    Map<?, ?> m = MAPPER.readValue(raw.toString(), Map.class);
                    return new Cached(((Number) m.get("status")).intValue(), String.valueOf(m.get("body")),
                            String.valueOf(m.get("hash")));
                }));
    }

    public Mono<Void> save(String tenant, String key, String path, String requestHash, int status, String body) {
        if (!enabled) return Mono.empty();
        try {
            String json = MAPPER.writeValueAsString(Map.of("status", status, "body", body, "hash", requestHash, "path", path));
            return redis.opsForHash().put(recordKey(tenant, key), "v", json)
                    .then(redis.expire(recordKey(tenant, key), ttl)).then();
        } catch (Exception e) {
            return Mono.empty();
        }
    }

    public static String recordKey(String tenant, String key) {
        return PREFIX + tenant + ":" + key;
    }

    public static String sha256(Object data) {
        byte[] input = data instanceof byte[] b ? b : String.valueOf(data).getBytes(StandardCharsets.UTF_8);
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(input);
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(java.util.Arrays.hashCode(input));
        }
    }

    /** 构造 40903 幂等冲突响应包络。 */
    public static Mono<Void> conflict(org.springframework.http.server.reactive.ServerHttpResponse resp, String traceId) {
        String body = GatewayContract.errorBody(409, "IDEMPOTENCY_CONFLICT", "幂等键复用但请求参数不同", traceId);
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        resp.setStatusCode(HttpStatus.CONFLICT);
        resp.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        resp.getHeaders().set("X-Trace-Id", traceId);
        resp.getHeaders().setContentLength(bytes.length);
        DataBuffer buf = resp.bufferFactory().wrap(bytes);
        return resp.writeWith(Mono.just(buf));
    }
}
