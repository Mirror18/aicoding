package com.aicoding.trace;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** Trace HTTP 入口：角色校验 + 响应包装，业务在 TraceService。 */
@RestController
@RequestMapping("/api")
public class TraceController {
    private final TraceService traceService;

    public TraceController(TraceService traceService) {
        this.traceService = traceService;
    }

    @GetMapping("/traces")
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit,
            @RequestParam(name = "layer", required = false) String layer) {
        RequestContext.requireRole("admin", "operator");
        int effectiveLimit = Math.min(limit, 1000);
        var safe = traceService.listTraces(limit, layer);
        return ApiResponse.ok(PageData.of(safe, (long) safe.size(), effectiveLimit, null, false));
    }

    @GetMapping("/traces/events")
    public ApiResponse<Map<String, Object>> events(
            @RequestParam(name = "limit", defaultValue = "50") @Min(1) @Max(1000) int limit,
            @RequestParam(name = "offset", defaultValue = "0") @Min(0) int offset,
            @RequestParam(name = "trace_id", required = false) String traceId,
            @RequestParam(name = "layer", required = false) String layer,
            @RequestParam(name = "status", required = false) String status,
            @RequestParam(name = "kind", required = false) String kind) {
        if (RequestContext.userId() != null || !RequestContext.roles().isEmpty()) {
            RequestContext.requireRole("admin", "operator");
        }
        return ApiResponse.ok(traceService.events(limit, offset, traceId, layer, status, kind));
    }

    @GetMapping("/traces/{traceId}")
    public ApiResponse<Map<String, Object>> spans(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(traceService.spans(traceId));
    }

    @GetMapping("/traces/{traceId}/tree")
    public ApiResponse<Map<String, Object>> tree(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(traceService.tree(traceId));
    }

    @GetMapping("/traces/{traceId}/export")
    public ApiResponse<String> exportJsonl(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(traceService.exportJsonl(traceId));
    }

    @PostMapping("/traces/retention")
    public ApiResponse<Map<String, Object>> cleanup(
            @RequestParam(name = "days", required = false) Integer days) {
        RequestContext.requireRole("admin");
        return ApiResponse.ok(traceService.cleanup(days));
    }

    @Scheduled(cron = "${aicoding.trace.cleanup-cron:0 30 3 * * *}")
    public void scheduledCleanup() {
        traceService.scheduledCleanup();
    }

    @PostMapping("/traces/spans")
    public ApiResponse<Map<String, Object>> ingest(@RequestBody JsonNode body) {
        return ApiResponse.ok(traceService.ingest(body));
    }

    @GetMapping("/healthz")
    public ApiResponse<Map<String, String>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok"));
    }
}
