package com.aicoding.audit;

import com.fasterxml.jackson.databind.ObjectMapper;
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

    @PostMapping("/events")
    public Map<String, Object> record(@RequestBody Map<String, Object> body) {
        String action = String.valueOf(body.getOrDefault("action", "unknown"));
        String actor = String.valueOf(body.getOrDefault("actor_id", "anonymous"));
        String type = String.valueOf(body.getOrDefault("actor_type", "user"));
        String tenant = String.valueOf(body.getOrDefault("tenant_id", "default"));
        String resource = body.get("resource") == null ? "" : String.valueOf(body.get("resource"));
        String result = String.valueOf(body.getOrDefault("result", "success"));
        String traceId = (String) body.get("trace_id");
        String ip = (String) body.get("ip");
        String ua = (String) body.get("user_agent");
        Object detail = body.getOrDefault("detail", Map.of());
        String detailJson;
        try { detailJson = mapper.writeValueAsString(detail); } catch (Exception e) { detailJson = "{}"; }
        jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, ip, user_agent, detail) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)",
                traceId, actor, type, tenant, action, resource, result, ip, ua, detailJson);
        return Map.of("recorded", true);
    }

    @GetMapping("/logs")
    public Map<String, Object> logs(@RequestParam(name="limit", defaultValue="100") int limit,
                                    @RequestParam(name = "actor", required = false) String actor,
                                    @RequestParam(name = "action", required = false) String action) {
        StringBuilder sql = new StringBuilder("SELECT * FROM audit.logs WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (actor != null) { sql.append(" AND actor_id = ?"); args.add(actor); }
        if (action != null) { sql.append(" AND action = ?"); args.add(action); }
        sql.append(" ORDER BY ts DESC LIMIT ?"); args.add(limit);
        var rows = jdbc.queryForList(sql.toString(), args.toArray());
        return Map.of("total", rows.size(), "items", rows);
    }

    @GetMapping("/export")
    public String export(@RequestParam(name="limit", defaultValue="1000") int limit) {
        var rows = jdbc.queryForList("SELECT * FROM audit.logs ORDER BY ts DESC LIMIT ?", limit);
        StringBuilder sb = new StringBuilder();
        try {
            for (var row : rows) sb.append(mapper.writeValueAsString(row)).append('\n');
        } catch (Exception e) { throw new RuntimeException(e); }
        return sb.toString();
    }

    @GetMapping("/healthz") public Map<String, String> healthz() { return Map.of("status", "ok"); }
}
