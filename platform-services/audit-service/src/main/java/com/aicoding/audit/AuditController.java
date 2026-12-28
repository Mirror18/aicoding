package com.aicoding.audit;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/** 审计日志：同步写入/查询/导出（append-only，PG audit.logs）。 */
@RestController
@RequestMapping("/api/audit")
public class AuditController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper = new ObjectMapper();

    public AuditController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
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

    /** 防 Mass Assignment（OWASP API3）：actor/tenant/ip/ua 一律以网关注入头为准。 */
    @PostMapping("/events")
    public ApiResponse<Map<String, Object>> record(@RequestBody(required = false) RecordEventRequest body) {
        RequestContext.requireRole("admin", "operator", "service");
        RecordEventRequest req = body == null
                ? new RecordEventRequest(null, null, null, null, null, null, null, null, null, null)
                : body;
        String action = req.action() == null || req.action().isBlank() ? "unknown" : req.action();
        String actor = RequestContext.userId() != null ? RequestContext.userId() : "anonymous";
        String type = req.actor_type() == null || req.actor_type().isBlank() ? "user" : req.actor_type();
        String tenant = RequestContext.tenantId();
        String resource = req.resource() == null ? "" : req.resource();
        String result = req.result() == null || req.result().isBlank() ? "success" : req.result();
        String traceId = RequestContext.traceId();
        String httpMethod = null;
        String requestPath = null;
        String entityId = null;
        String oldValue = null;
        String newValue = null;
        if (req.detail() instanceof Map<?, ?> detailMap) {
            httpMethod = str(detailMap.get("http_method"));
            requestPath = str(detailMap.get("request_path"));
            entityId = str(detailMap.get("entity_id"));
            oldValue = str(detailMap.get("old_value"));
            newValue = str(detailMap.get("new_value"));
        } else if (req.detail() != null) {
            try { newValue = mapper.writeValueAsString(req.detail()); }
            catch (Exception e) { throw ApiException.badRequest("detail 无法序列化为 JSON"); }
        }
        jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, " +
                        "client_ip, user_agent, http_method, request_path, entity_id, old_value, new_value) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                traceId, actor, type, tenant, action, resource, result,
                req.ip(), req.user_agent(), httpMethod, requestPath, entityId, oldValue, newValue);
        return ApiResponse.ok(Map.of("recorded", true));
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
        int effectiveLimit = Math.min(limit, 1000);
        StringBuilder sql = new StringBuilder("SELECT * FROM audit.logs WHERE 1=1");
        StringBuilder countSql = new StringBuilder("SELECT COUNT(*) FROM audit.logs WHERE 1=1");
        List<Object> args = new ArrayList<>();
        StringBuilder cond = new StringBuilder();
        if (actor != null) { cond.append(" AND actor_id = ?"); args.add(actor); }
        if (action != null) { cond.append(" AND action = ?"); args.add(action); }
        if (result != null) { cond.append(" AND result = ?"); args.add(result); }
        if (tenant != null) { cond.append(" AND tenant_id = ?"); args.add(tenant); }
        if (from != null) { cond.append(" AND ts >= ?::timestamptz"); args.add(from); }
        if (to != null) { cond.append(" AND ts < ?::timestamptz"); args.add(to); }
        List<Object> pageArgs = new ArrayList<>(args);
        if (cursor != null) { cond.append(" AND id < ?"); pageArgs.add(cursor); }
        sql.append(cond).append(" ORDER BY id DESC LIMIT ?"); pageArgs.add(effectiveLimit);
        countSql.append(cond);
        var rows = jdbc.queryForList(sql.toString(), pageArgs.toArray());
        boolean hasMore = rows.size() >= effectiveLimit;
        Long nextCursor = hasMore && !rows.isEmpty()
                ? ((Number) rows.get(rows.size() - 1).get("id")).longValue() : null;
        Long total = null;
        if (cursor == null) {
            Long c = jdbc.queryForObject(countSql.toString(), Long.class, args.toArray());
            total = c == null ? 0 : c;
        }
        return ApiResponse.ok(PageData.of(rows, total, effectiveLimit,
                nextCursor == null ? null : String.valueOf(nextCursor), hasMore));
    }

    @GetMapping("/export")
    public ApiResponse<String> export(@RequestParam(name = "limit", defaultValue = "1000") @Min(1) @Max(50000) int limit,
                                      @RequestParam(name = "actor", required = false) @Size(max = 128) String actor,
                                      @RequestParam(name = "action", required = false) @Size(max = 128) String action,
                                      @RequestParam(name = "from", required = false) String from,
                                      @RequestParam(name = "to", required = false) String to) {
        RequestContext.requireRole("admin", "operator");
        int effectiveLimit = Math.min(limit, 50000);
        StringBuilder sql = new StringBuilder("SELECT * FROM audit.logs WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (actor != null) { sql.append(" AND actor_id = ?"); args.add(actor); }
        if (action != null) { sql.append(" AND action = ?"); args.add(action); }
        if (from != null) { sql.append(" AND ts >= ?::timestamptz"); args.add(from); }
        if (to != null) { sql.append(" AND ts < ?::timestamptz"); args.add(to); }
        sql.append(" ORDER BY id DESC LIMIT ?"); args.add(effectiveLimit);
        var rows = jdbc.queryForList(sql.toString(), args.toArray());
        StringBuilder sb = new StringBuilder();
        try {
            for (var row : rows) sb.append(mapper.writeValueAsString(row)).append('\n');
        } catch (Exception e) { throw new RuntimeException(e); }
        return ApiResponse.ok(sb.toString());
    }

    @Value("${aicoding.audit.retention-days:365}") private int retentionDays;
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AuditController.class);

    /** 每日定时清理超过 retention-days 的审计日志。 */
    @org.springframework.scheduling.annotation.Scheduled(cron = "${aicoding.audit.cleanup-cron:0 45 3 * * *}")
    public void scheduledCleanup() {
        try {
            int deleted = jdbc.update("DELETE FROM audit.logs WHERE ts < NOW() - (? * INTERVAL '1 day')", retentionDays);
            if (deleted > 0) log.info("audit retention cleanup: deleted={}, retention_days={}", deleted, retentionDays);
        } catch (Exception e) {
            log.warn("event=degrade component=audit_retention reason=cleanup_failed error={}", e.getMessage());
        }
    }

    @GetMapping("/healthz") public ApiResponse<Map<String, Object>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok", "retention_days", retentionDays));
    }
}
