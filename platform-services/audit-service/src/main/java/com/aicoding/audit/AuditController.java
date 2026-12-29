package com.aicoding.audit;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** 审计日志 HTTP 入口：参数校验 + 角色校验 + 响应包装，业务在 AuditService。 */
@RestController
@RequestMapping("/api/audit")
public class AuditController {
    private final AuditService auditService;

    public AuditController(AuditService auditService) {
        this.auditService = auditService;
    }

    public record RecordEventRequest(
            @Size(max = 128) String action,
            @Size(max = 128) String actor_id,
            @Size(max = 32) String actor_type,
            @Size(max = 64) String tenant_id,
            @Size(max = 512) String resource,
            @Size(max = 32) String result,
            @Size(max = 64) String trace_id,
            @Size(max = 64) String ip,
            @Size(max = 512) String user_agent,
            Object detail
    ) {}

    @PostMapping("/events")
    public ApiResponse<Map<String, Object>> record(@RequestBody(required = false) RecordEventRequest body) {
        RequestContext.requireRole("admin", "operator", "service");
        RecordEventRequest req = body == null
                ? new RecordEventRequest(null, null, null, null, null, null, null, null, null, null)
                : body;
        return ApiResponse.ok(auditService.record(new AuditService.EventInput(
                req.action(), req.actor_type(), req.resource(), req.result(),
                req.detail(), req.ip(), req.user_agent())));
    }

    @GetMapping("/logs")
    public ApiResponse<PageData<Map<String, Object>>> logs(
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit,
            @RequestParam(name = "actor", required = false) @Size(max = 128) String actor,
            @RequestParam(name = "action", required = false) @Size(max = 128) String action,
            @RequestParam(name = "result", required = false) @Size(max = 32) String result,
            @RequestParam(name = "tenant", required = false) @Size(max = 64) String tenant,
            @RequestParam(name = "from", required = false) String from,
            @RequestParam(name = "to", required = false) String to,
            @RequestParam(name = "cursor", required = false) Long cursor) {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(auditService.logs(limit, actor, action, result, tenant, from, to, cursor));
    }

    @GetMapping("/export")
    public ApiResponse<String> export(@RequestParam(name = "limit", defaultValue = "1000") @Min(1) @Max(50000) int limit,
                                      @RequestParam(name = "actor", required = false) @Size(max = 128) String actor,
                                      @RequestParam(name = "action", required = false) @Size(max = 128) String action,
                                      @RequestParam(name = "from", required = false) String from,
                                      @RequestParam(name = "to", required = false) String to) {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(auditService.export(limit, actor, action, from, to));
    }

    @Scheduled(cron = "${aicoding.audit.cleanup-cron:0 45 3 * * *}")
    public void scheduledCleanup() {
        auditService.scheduledCleanup();
    }

    @GetMapping("/healthz")
    public ApiResponse<Map<String, Object>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok", "retention_days", auditService.retentionDays()));
    }
}
