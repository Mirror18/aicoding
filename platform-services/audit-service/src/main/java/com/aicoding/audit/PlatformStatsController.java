package com.aicoding.audit;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.RequestContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 平台健康统计（供 admin 运维页展示）：Outbox 积压、死信队列、审计与 Trace 体量。
 * 只读查询 platform / audit / traces schema，不做任何写入。
 */
@RestController
@RequestMapping("/api/platform")
public class PlatformStatsController {
    private final JdbcTemplate jdbc;

    public PlatformStatsController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/stats")
    public ApiResponse<Map<String, Object>> stats() {
        RequestContext.requireRole("admin", "operator");
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("outbox", outboxStats());
        resp.put("dead_letter", deadLetterStats());
        resp.put("audit_count", countSafe("SELECT COUNT(*) FROM audit.logs"));
        resp.put("audit_failures", countSafe("SELECT COUNT(*) FROM audit.logs WHERE result <> 'success'"));
        resp.put("trace_spans", countSafe("SELECT COUNT(*) FROM traces.spans"));
        resp.put("users", countSafe("SELECT COUNT(*) FROM auth.users WHERE enabled"));
        return ApiResponse.ok(resp);
    }

    private Map<String, Object> outboxStats() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("pending", countSafe("SELECT COUNT(*) FROM platform.outbox WHERE status = 'PENDING'"));
        m.put("published", countSafe("SELECT COUNT(*) FROM platform.outbox WHERE status = 'PUBLISHED'"));
        m.put("failed", countSafe("SELECT COUNT(*) FROM platform.outbox WHERE status <> 'PENDING' AND status <> 'PUBLISHED'"));
        m.put("oldest_pending_ts", queryOne(
                "SELECT MIN(created_at) FROM platform.outbox WHERE status = 'PENDING'"));
        return m;
    }

    private Map<String, Object> deadLetterStats() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("total", countSafe("SELECT COUNT(*) FROM platform.dead_letter"));
        m.put("recent", jdbc.queryForList(
                "SELECT id, event_type, error, created_at FROM platform.dead_letter ORDER BY id DESC LIMIT 10"));
        return m;
    }

    private long countSafe(String sql) {
        try {
            Long c = jdbc.queryForObject(sql, Long.class);
            return c == null ? 0 : c;
        } catch (Exception e) {
            return -1;
        }
    }

    private Object queryOne(String sql) {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(sql);
            return rows.isEmpty() ? null : rows.get(0).values().iterator().next();
        } catch (Exception e) {
            return null;
        }
    }
}
