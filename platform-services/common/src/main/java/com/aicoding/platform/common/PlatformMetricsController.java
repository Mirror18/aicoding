package com.aicoding.platform.common;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 平台 API 指标端点（供 Prometheus 采集 /actuator/prometheus 的补充）。 */
@RestController
public class PlatformMetricsController {
    @GetMapping("/actuator/platform-metrics")
    public ResponseEntity<ApiResponse<Map<String, Object>>> metrics() {
        long requests = PlatformTraceSpanFilter.requestCount();
        long errors = PlatformTraceSpanFilter.errorCount();
        long totalMs = PlatformTraceSpanFilter.totalLatencyMs();
        double avgMs = requests == 0 ? 0.0 : (double) totalMs / requests;
        double errorRate = requests == 0 ? 0.0 : (double) errors / requests;
        return ResponseEntity.ok(ApiResponse.ok(Map.of(
                "requests_total", requests,
                "errors_total", errors,
                "error_rate", errorRate,
                "avg_latency_ms", avgMs
        )));
    }
}
