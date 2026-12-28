package com.aicoding.platform.common;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.UUID;

/**
 * Java 平台服务 Trace span 落盘 + API 指标采集。
 * - span 写 $AICODING_TRACE_DIR/trace.jsonl（best-effort，不中断业务）；
 * - 指标注册到 Micrometer（/actuator/prometheus）：aicoding_platform_http_requests_total /
 *   aicoding_platform_http_errors_total / aicoding_platform_http_latency_seconds。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 15)
public class PlatformTraceSpanFilter extends OncePerRequestFilter {
    private Counter requestsCounter;
    private Counter errorsCounter;
    private Timer latencyTimer;

    @Autowired(required = false)
    public void bindMetrics(MeterRegistry registry) {
        if (registry == null) return;
        requestsCounter = Counter.builder("aicoding_platform_http_requests_total")
                .description("Platform service HTTP requests").register(registry);
        errorsCounter = Counter.builder("aicoding_platform_http_errors_total")
                .description("Platform service HTTP requests with status >= 400").register(registry);
        latencyTimer = Timer.builder("aicoding_platform_http_latency")
                .description("Platform service HTTP request latency").register(registry);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        long start = System.nanoTime();
        String traceId = RequestContext.traceId();
        String spanId = "sp_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        if (requestsCounter != null) requestsCounter.increment();
        boolean failed = false;
        try {
            chain.doFilter(request, response);
        } catch (Exception e) {
            failed = true;
            if (errorsCounter != null) errorsCounter.increment();
            throw e;
        } finally {
            long latencyNs = System.nanoTime() - start;
            if (!failed && response.getStatus() >= 400 && errorsCounter != null) {
                errorsCounter.increment();
            }
            if (latencyTimer != null) latencyTimer.record(latencyNs, java.util.concurrent.TimeUnit.NANOSECONDS);
            emitSpan(request, response, traceId, spanId, latencyNs / 1_000_000L);
        }
    }

    private void emitSpan(HttpServletRequest request, HttpServletResponse response,
                          String traceId, String spanId, long latencyMs) {
        String dir = System.getenv().getOrDefault("AICODING_TRACE_DIR", "./traces");
        try {
            Path path = Path.of(dir, "trace.jsonl");
            Files.createDirectories(path.getParent());
            String json = String.format(
                    "{\"ts\":\"%s\",\"trace_id\":\"%s\",\"span_id\":\"%s\",\"parent_id\":null,"
                            + "\"layer\":\"PLATFORM\",\"kind\":\"http\",\"name\":\"%s %s\","
                            + "\"status\":\"%s\",\"http_status\":%d,\"latency_ms\":%d,\"attrs\":{}}\n",
                    Instant.now().toString(), traceId, spanId,
                    request.getMethod(), request.getRequestURI(),
                    response.getStatus() >= 400 ? "error" : "ok", response.getStatus(), latencyMs);
            Files.writeString(path, json, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (Exception ignored) {
            // Trace 写入失败不中断业务
        }
    }
}
