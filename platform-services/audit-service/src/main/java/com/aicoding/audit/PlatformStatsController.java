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
 * 平台健康统计（供 admin 运维页展示）：审计与 Trace 体量等。
 * 只读查询 audit / traces / auth schema，不做任何写入。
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
        // Outbox/DeadLetter 链路已移除（V7 删除物理表）；保留兼容字段供存量前端展示
        Map<String, Object> outbox = new LinkedHashMap<>();
        outbox.put("pending", 0);
        outbox.put("published", 0);
        outbox.put("failed", 0);
        outbox.put("oldest_pending_ts", null);
        outbox.put("deprecated", true);
        resp.put("outbox", outbox);
        Map<String, Object> deadLetter = new LinkedHashMap<>();
        deadLetter.put("total", 0);
        deadLetter.put("recent", List.of());
        deadLetter.put("deprecated", true);
        resp.put("dead_letter", deadLetter);
        resp.put("audit_count", countSafe("SELECT COUNT(*) FROM audit.logs"));
        resp.put("audit_failures", countSafe("SELECT COUNT(*) FROM audit.logs WHERE result <> 'success'"));
        resp.put("trace_spans", countSafe("SELECT COUNT(*) FROM traces.spans"));
        resp.put("users", countSafe("SELECT COUNT(*) FROM auth.users WHERE enabled"));
        return ApiResponse.ok(resp);
    }

    private long countSafe(String sql) {
        try {
            Long c = jdbc.queryForObject(sql, Long.class);
            return c == null ? 0 : c;
        } catch (Exception e) {
            return -1;
        }
    }

}
