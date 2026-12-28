package com.aicoding.gateway;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.cloud.gateway.filter.ratelimit.RateLimiter;
import org.springframework.cloud.gateway.filter.ratelimit.RedisRateLimiter;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.cloud.context.config.annotation.RefreshScope;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

/**
 * 网关令牌桶限流：直接调用 Spring Cloud Gateway 官方 {@link RedisRateLimiter}
 * （Redis Lua 脚本 {@code request_rate_limiter.lua}，key={@code request_rate_limiter.{client}.tokens/timestamp}）。
 *
 * 说明：网关路由由 {@code GatewayNormalizationConfig.normalizedRouteLocator} 以编程方式定义，
 * 不走 {@code GatewayProperties.default-filters}，因此原 default-filters 中的 RequestRateLimiter 实际不会执行；
 * 这里以全局过滤器显式调用同一个 RedisRateLimiter Bean，保证限流生效且响应头来自真实桶状态。
 * 被拒绝返回 429 统一错误包络 + Retry-After；Redis 不可用时显式告警并 fail-closed 503。
 */
@Component
@RefreshScope
public class GatewayRateLimitFilter implements GlobalFilter, Ordered {
    private static final Logger log = LoggerFactory.getLogger(GatewayRateLimitFilter.class);

    private final RedisRateLimiter rateLimiter;
    private final int replenishRate;
    private final int burstCapacity;

    public GatewayRateLimitFilter(
            RedisRateLimiter rateLimiter,
            @Value("${spring.cloud.gateway.redis-rate-limiter.replenishRate:600}") int replenishRate,
            @Value("${spring.cloud.gateway.redis-rate-limiter.burstCapacity:1200}") int burstCapacity) {
        this.rateLimiter = rateLimiter;
        this.replenishRate = Math.max(1, replenishRate);
        this.burstCapacity = Math.max(1, burstCapacity);
        // RedisRateLimiter 的 per-route 配置由 FilterArgsEvent 注入（RequestRateLimiter 路由过滤器）；
        // 本过滤器直接用 Bean 调用，需要显式登记默认桶配置，否则 loadConfiguration 抛 No Configuration found。
        rateLimiter.getConfig().put("defaultFilters", new RedisRateLimiter.Config()
                .setReplenishRate(this.replenishRate)
                .setBurstCapacity(this.burstCapacity)
                .setRequestedTokens(1));
        rateLimiter.setIncludeHeaders(true);
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        String traceId = GatewayContract.traceId(req.getHeaders().getFirst("X-Trace-Id"));
        String client = req.getRemoteAddress() != null && req.getRemoteAddress().getAddress() != null
                ? req.getRemoteAddress().getAddress().getHostAddress() : "unknown";
        Route route = exchange.getAttribute(org.springframework.cloud.gateway.support.ServerWebExchangeUtils.GATEWAY_ROUTE_ATTR);
        String routeId = route != null ? route.getId() : "gateway";
        return rateLimiter.isAllowed(routeId, client)
                .flatMap(response -> {
                    applyRateLimitHeaders(exchange.getResponse(), response);
                    if (response.isAllowed()) {
                        return chain.filter(exchange);
                    }
                    long retryAfter = Math.max(1, (long) Math.ceil(1.0 / replenishRate));
                    exchange.getResponse().getHeaders().set("Retry-After", String.valueOf(retryAfter));
                    return writeError(exchange.getResponse(), HttpStatus.TOO_MANY_REQUESTS,
                            GatewayContract.errorBody(429, "RATE_LIMITED", "请求频率超限，请稍后重试", traceId), traceId);
                })
                .onErrorResume(exc -> {
                    log.warn("event=degrade component=gateway_ratelimit reason=redis_unavailable action=fail_closed error={}",
                            exc.toString());
                    exchange.getResponse().getHeaders().set("Retry-After", "60");
                    return writeError(exchange.getResponse(), HttpStatus.SERVICE_UNAVAILABLE,
                            GatewayContract.errorBody(503, "SERVICE_UNAVAILABLE", "限流服务不可用", traceId), traceId);
                });
    }

    private void applyRateLimitHeaders(ServerHttpResponse resp, RateLimiter.Response limiterResponse) {
        if (limiterResponse.getHeaders() != null) {
            for (Map.Entry<String, String> entry : limiterResponse.getHeaders().entrySet()) {
                resp.getHeaders().set(entry.getKey(), entry.getValue());
            }
        }
        // 文档契约补充头：Limit=桶容量常量；Reset=下个令牌可用的最晚时刻（按 replenishRate 计算）
        resp.getHeaders().set("X-RateLimit-Limit", String.valueOf(burstCapacity));
        long resetAt = Instant.now().getEpochSecond() + Math.max(1, (long) Math.ceil(1.0 / replenishRate));
        resp.getHeaders().set("X-RateLimit-Reset", String.valueOf(resetAt));
    }

    private Mono<Void> writeError(ServerHttpResponse resp, HttpStatus status, String body, String traceId) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        resp.setStatusCode(status);
        resp.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        resp.getHeaders().set("X-Trace-Id", traceId);
        resp.getHeaders().setContentLength(bytes.length);
        return resp.writeWith(Mono.just(resp.bufferFactory().wrap(bytes)));
    }

    @Override
    public int getOrder() {
        // 在 IdentityHeaderFilter(HIGHEST+10) 之前执行：未认证请求同样受全局限流保护
        return Ordered.HIGHEST_PRECEDENCE + 5;
    }
}
