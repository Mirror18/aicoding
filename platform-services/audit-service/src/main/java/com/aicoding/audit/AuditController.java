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
                                    @RequestParam(name = "action", required = false) String action,
                                    @RequestParam(name = "result", required = false) String result,
                                    @RequestParam(name = "tenant", required = false) String tenant,
                                    @RequestParam(name = "from", required = false) String from,
                                    @RequestParam(name = "to", required = false) String to,
                                    @RequestParam(name = "cursor", required = false) Long cursor) {
        // 游标分页：cursor 为上一页最后一条 id，避免深翻页 OFFSET 扫描；total 仅首页计算。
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
        sql.append(cond).append(" ORDER BY id DESC LIMIT ?"); pageArgs.add(Math.min(limit, 1000));
        countSql.append(cond);
        var rows = jdbc.queryForList(sql.toString(), pageArgs.toArray());
        boolean hasMore = rows.size() >= Math.min(limit, 1000);
        Long nextCursor = hasMore && !rows.isEmpty()
                ? ((Number) rows.get(rows.size() - 1).get("id")).longValue() : null;
        long total;
        if (cursor == null) {
            Long c = jdbc.queryForObject(countSql.toString(), Long.class, args.toArray());
            total = c == null ? 0 : c;
        } else {
            total = -1; // 游标翻页时不再重复 COUNT
        }
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("total", total);
        resp.put("has_more", hasMore);
        resp.put("next_cursor", nextCursor);
        resp.put("items", rows);
        return resp;
    }

    @GetMapping("/export")
    public String export(@RequestParam(name="limit", defaultValue="1000") int limit,
                         @RequestParam(name = "actor", required = false) String actor,
                         @RequestParam(name = "action", required = false) String action,
                         @RequestParam(name = "from", required = false) String from,
                         @RequestParam(name = "to", required = false) String to) {
        StringBuilder sql = new StringBuilder("SELECT * FROM audit.logs WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (actor != null) { sql.append(" AND actor_id = ?"); args.add(actor); }
        if (action != null) { sql.append(" AND action = ?"); args.add(action); }
        if (from != null) { sql.append(" AND ts >= ?::timestamptz"); args.add(from); }
        if (to != null) { sql.append(" AND ts < ?::timestamptz"); args.add(to); }
        sql.append(" ORDER BY id DESC LIMIT ?"); args.add(Math.min(limit, 50000));
        var rows = jdbc.queryForList(sql.toString(), args.toArray());
        StringBuilder sb = new StringBuilder();
        try {
            for (var row : rows) sb.append(mapper.writeValueAsString(row)).append('\n');
        } catch (Exception e) { throw new RuntimeException(e); }
        return sb.toString();
    }

    @GetMapping("/healthz") public Map<String, String> healthz() { return Map.of("status", "ok"); }
}
