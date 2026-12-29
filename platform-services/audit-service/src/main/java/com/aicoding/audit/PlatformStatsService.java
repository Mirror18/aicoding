package com.aicoding.audit;

import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 平台健康统计服务：只读聚合 audit / traces / auth 体量。 */
@Service
public class PlatformStatsService {
    private final AuditRepository repo;

    public PlatformStatsService(AuditRepository repo) {
        this.repo = repo;
    }

    public Map<String, Object> stats() {
        Map<String, Object> resp = new LinkedHashMap<>();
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
        return resp;
    }

    private long countSafe(String sql) {
        try {
            return repo.countBySql(sql);
        } catch (Exception e) {
            return -1;
        }
    }
}
