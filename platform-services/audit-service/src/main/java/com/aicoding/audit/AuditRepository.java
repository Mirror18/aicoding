package com.aicoding.audit;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** audit.logs 数据访问（append-only 写入、条件查询、导出与保留期清理）。 */
@Repository
public class AuditRepository {
    private final JdbcTemplate jdbc;

    public AuditRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record EventRow(String traceId, String actorId, String actorType, String tenantId,
                           String action, String resource, String result,
                           String clientIp, String userAgent, String httpMethod,
                           String requestPath, String entityId, String oldValue, String newValue) {}

    public void insert(EventRow e) {
        jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, "
                        + "client_ip, user_agent, http_method, request_path, entity_id, old_value, new_value) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                e.traceId(), e.actorId(), e.actorType(), e.tenantId(), e.action(), e.resource(), e.result(),
                e.clientIp(), e.userAgent(), e.httpMethod(), e.requestPath(), e.entityId(), e.oldValue(), e.newValue());
    }

    /** 按过滤条件拼 WHERE 与参数（供分页与导出复用）。 */
    public static String whereClause(List<Object> args, String actor, String action, String result,
                                     String tenant, String from, String to) {
        StringBuilder cond = new StringBuilder();
        if (actor != null) { cond.append(" AND actor_id = ?"); args.add(actor); }
        if (action != null) { cond.append(" AND action = ?"); args.add(action); }
        if (result != null) { cond.append(" AND result = ?"); args.add(result); }
        if (tenant != null) { cond.append(" AND tenant_id = ?"); args.add(tenant); }
        if (from != null) { cond.append(" AND ts >= ?::timestamptz"); args.add(from); }
        if (to != null) { cond.append(" AND ts < ?::timestamptz"); args.add(to); }
        return cond.toString();
    }

    public List<Map<String, Object>> query(String cond, List<Object> pageArgs, int limit) {
        List<Object> args = new ArrayList<>(pageArgs);
        args.add(limit);
        return jdbc.queryForList("SELECT * FROM audit.logs WHERE 1=1" + cond + " ORDER BY id DESC LIMIT ?",
                args.toArray());
    }

    public long count(String cond, List<Object> args) {
        Long c = jdbc.queryForObject("SELECT COUNT(*) FROM audit.logs WHERE 1=1" + cond, Long.class, args.toArray());
        return c == null ? 0 : c;
    }

    public int deleteOlderThan(int days) {
        return jdbc.update("DELETE FROM audit.logs WHERE ts < NOW() - (? * INTERVAL '1 day')", days);
    }

    public long countBySql(String sql) {
        Long c = jdbc.queryForObject(sql, Long.class);
        return c == null ? 0 : c;
    }
}
