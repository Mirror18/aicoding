package com.aicoding.platform.common;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Java 平台服务 Trace span 上报 + API 指标采集。
 * - span 经内部 ingest 接口写入 PG traces.spans（trace-service POST /api/traces/spans，best-effort）；
 *   ingest 不可用时回退 $AICODING_TRACE_DIR/trace.jsonl（仅本地兜底）；
 * - 指标注册到 Micrometer（/actuator/prometheus）：aicoding_platform_http_requests_total /
 *   aicoding_platform_http_errors_total / aicoding_platform_http_latency_seconds。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 25)
public class PlatformTraceSpanFilter extends OncePerRequestFilter {
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2)).build();

    private Counter requestsCounter;
    private Counter errorsCounter;
    private Timer latencyTimer;

    @Value("${aicoding.trace-ingest-url:}")
    private String ingestUrl;

    @Value("${aicoding.trace-ingest-timeout-ms:2000}")
    private long ingestTimeoutMs;

    @Value("${spring.application.name:platform}")
    private String serviceName;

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
            String path = request.getRequestURI();
            boolean skip = path.startsWith("/actuator") || path.endsWith("/healthz")
                    || path.startsWith("/api/traces/spans");
            if (!skip) {
                emitSpan(request, response, traceId, spanId, latencyNs / 1_000_000L);
            }
        }
    }

    private void emitSpan(HttpServletRequest request, HttpServletResponse response,
                          String traceId, String spanId, long latencyMs) {
        String service = serviceName == null || serviceName.isBlank() ? "platform" : serviceName;
        String name = request.getMethod() + " " + request.getRequestURI();
        String status = response.getStatus() >= 400 ? "error" : "ok";
        String json = String.format(
                "{\"ts\":\"%s\",\"trace_id\":\"%s\",\"span_id\":\"%s\",\"parent_id\":null,"
                        + "\"layer\":\"PLATFORM\",\"service\":\"%s\",\"kind\":\"http\",\"name\":\"%s\","
                        + "\"status\":\"%s\",\"http_status\":%d,\"duration_ms\":%d}",
                Instant.now().toString(), esc(traceId), esc(spanId), esc(service), esc(name),
                status, response.getStatus(), latencyMs);
        if (ingestUrl != null && !ingestUrl.isBlank()) {
            try {
                HttpRequest httpRequest = HttpRequest.newBuilder(URI.create(ingestUrl))
                        .timeout(Duration.ofMillis(Math.max(200, ingestTimeoutMs)))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(json))
                        .build();
                HTTP.sendAsync(httpRequest, HttpResponse.BodyHandlers.discarding())
                        .whenComplete((resp, err) -> {
                            if (err != null || resp == null || resp.statusCode() >= 400) {
                                writeFallback(json);
                            }
                        });
                return;
            } catch (Exception e) {
                writeFallback(json);
                return;
            }
        }
        writeFallback(json);
    }

    private static String esc(String value) {
        return value == null ? "" : value.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    private void writeFallback(String json) {
        String dir = System.getenv().getOrDefault("AICODING_TRACE_DIR", "./traces");
        try {
            Path path = Path.of(dir, "trace.jsonl");
            Files.createDirectories(path.getParent());
            Files.writeString(path, json + "\n", StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (Exception ignored) {
            // Trace 写入失败不中断业务
        }
    }
}
