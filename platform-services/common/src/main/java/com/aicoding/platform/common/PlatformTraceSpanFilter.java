package com.aicoding.platform.common;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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
import java.util.concurrent.atomic.LongAdder;

/**
 * Java 平台服务 Trace span 落盘 + API 指标采集（Prometheus 文本格式）。
 * 写 $AICODING_TRACE_DIR/trace.jsonl（best-effort，不中断业务）；
 * 指标经 GET /actuator/prometheus 由 Micrometer 暴露，本类维护计数器供扩展。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 15)
public class PlatformTraceSpanFilter extends OncePerRequestFilter {
    private static final LongAdder REQUESTS = new LongAdder();
    private static final LongAdder ERRORS = new LongAdder();
    private static final LongAdder TOTAL_LATENCY_MS = new LongAdder();

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        long start = System.nanoTime();
        String traceId = RequestContext.traceId();
        String spanId = "sp_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        REQUESTS.increment();
        try {
            chain.doFilter(request, response);
        } catch (Exception e) {
            ERRORS.increment();
            throw e;
        } finally {
            long latencyMs = (System.nanoTime() - start) / 1_000_000L;
            TOTAL_LATENCY_MS.add(latencyMs);
            emitSpan(request, response, traceId, spanId, latencyMs);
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

    public static long requestCount() { return REQUESTS.sum(); }
    public static long errorCount() { return ERRORS.sum(); }
    public static long totalLatencyMs() { return TOTAL_LATENCY_MS.sum(); }
}
