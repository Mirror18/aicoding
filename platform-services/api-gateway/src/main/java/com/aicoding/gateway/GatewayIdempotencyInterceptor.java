package com.aicoding.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.context.config.annotation.RefreshScope;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * 网关幂等拦截：POST + Idempotency-Key + 非协议兼容路径时，
 * 先查 Redis 首响；同键同参回放首响，同键改参返回 40903 冲突。
 */
@Component
@RefreshScope
public class GatewayIdempotencyInterceptor {
    private final GatewayIdempotencyService idempotency;
    private final boolean enabled;

    public GatewayIdempotencyInterceptor(
            GatewayIdempotencyService idempotency,
            @Value("${aicoding.gateway.normalization.enabled:true}") boolean enabled) {
        this.idempotency = idempotency;
        this.enabled = enabled;
    }

    public Mono<Void> intercept(ServerWebExchange exchange, ServerWebExchange next,
                                String path, String traceId, String tenant,
                                GatewayFilterChain chain) {
        var req = exchange.getRequest();
        var resp = exchange.getResponse();
        String key = req.getHeaders().getFirst("Idempotency-Key");
        if (!enabled || !"POST".equalsIgnoreCase(req.getMethod().name())
                || key == null || key.isBlank() || GatewayContract.isProtocolNative(path)) {
            return chain.filter(next);
        }
        String trimmedKey = key.trim();
        return req.getBody().reduce(new byte[0], (acc, buf) -> {
            byte[] chunk = new byte[buf.readableByteCount()];
            buf.read(chunk);
            DataBufferUtils.release(buf);
            byte[] merged = Arrays.copyOf(acc, acc.length + chunk.length);
            System.arraycopy(chunk, 0, merged, acc.length, chunk.length);
            return merged;
        }).flatMap(bodyBytes -> {
            String body = new String(bodyBytes, StandardCharsets.UTF_8);
            String hash = GatewayIdempotencyService.sha256(body);
            return idempotency.check(tenant, trimmedKey, path, hash)
                    .flatMap(cached -> {
                        if (!cached.hash().equals(hash)) {
                            return GatewayIdempotencyService.conflict(resp, traceId);
                        }
                        byte[] bytes = GatewayEnvelope.normalizeEnvelope(cached.body(), traceId)
                                .getBytes(StandardCharsets.UTF_8);
                        resp.setStatusCode(GatewayErrorCatalog.statusOf(cached.status()));
                        resp.getHeaders().setContentType(MediaType.APPLICATION_JSON);
                        resp.getHeaders().set("X-Trace-Id", traceId);
                        resp.getHeaders().set("X-Idempotent-Replay", "true");
                        resp.getHeaders().setContentLength(bytes.length);
                        return resp.writeWith(Mono.just(resp.bufferFactory().wrap(bytes)));
                    })
                    .switchIfEmpty(Mono.defer(() -> chain.filter(next)));
        });
    }
}
