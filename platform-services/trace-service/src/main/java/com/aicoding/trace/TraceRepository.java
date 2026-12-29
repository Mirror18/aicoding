package com.aicoding.trace;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** traces schema 数据访问：span 列表/详情/属性子表/写入/保留期清理。 */
@Repository
public class TraceRepository {
    private final JdbcTemplate jdbc;

    public TraceRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> listTraces(int limit, String layer) {
        String sql = layer == null
                ? "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers "
                  + "FROM traces.spans GROUP BY trace_id ORDER BY started_at DESC LIMIT ?"
                : "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers "
                  + "FROM traces.spans WHERE layer = ? GROUP BY trace_id ORDER BY started_at DESC LIMIT ?";
        return layer == null ? jdbc.queryForList(sql, limit) : jdbc.queryForList(sql, layer, limit);
    }

    public List<Map<String, Object>> listEvents(String whereSql, List<Object> args, int limit, int offset) {
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(limit);
        pageArgs.add(offset);
        return jdbc.queryForList(
                "SELECT trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration_ms "
                        + "FROM traces.spans" + whereSql + " ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?",
                pageArgs.toArray());
    }

    public List<Map<String, Object>> findSpans(String traceId) {
        return jdbc.queryForList("SELECT * FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
    }

    public List<Map<String, Object>> findTreeRows(String traceId) {
        return jdbc.queryForList(
                "SELECT span_id, parent_id, layer, kind, name, status, ts, duration_ms "
                        + "FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
    }

    public Map<String, Map<String, String>> loadSpanAttributes(String traceId) {
        var attrRows = jdbc.queryForList(
                "SELECT span_id, attr_key, attr_value FROM traces.span_attributes WHERE trace_id = ?",
                traceId);
        Map<String, Map<String, String>> out = new java.util.HashMap<>();
        for (var row : attrRows) {
            String spanId = String.valueOf(row.get("span_id"));
            out.computeIfAbsent(spanId, k -> new java.util.LinkedHashMap<>())
                    .put(String.valueOf(row.get("attr_key")), String.valueOf(row.get("attr_value")));
        }
        return out;
    }

    public int deleteOlderThan(int days) {
        return jdbc.update("DELETE FROM traces.spans WHERE ts < NOW() - (? * INTERVAL '1 day')", days);
    }

    public int deleteOrphanAttributes() {
        return jdbc.update(
                "DELETE FROM traces.span_attributes a WHERE NOT EXISTS ("
                        + "SELECT 1 FROM traces.spans s WHERE s.trace_id = a.trace_id AND s.span_id = a.span_id)");
    }

    public int insertSpan(String traceId, String spanId, String parentId, String layer, String service,
                          String kind, String name, String status, String ts, Double durationMs) {
        String sql = "INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, service, kind, name, status, ts, duration_ms) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?::timestamptz, NOW()), ?) "
                + "ON CONFLICT (trace_id, span_id) DO NOTHING";
        return jdbc.update(sql, traceId, spanId, parentId, layer, service, kind, name, status, ts, durationMs);
    }
}
