package com.aicoding.trace;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

/** 查询 PG traces.spans：按 trace_id 聚合调用树、过滤查询、JSONL 导出、保留期清理。 */
@RestController
@RequestMapping("/api")
public class TraceController {
    private final JdbcTemplate jdbc;

    public TraceController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/traces")
    public Map<String, Object> list(@RequestParam(name="limit", defaultValue="100") int limit,
                                    @RequestParam(name = "layer", required = false) String layer) {
        // ARRAY_AGG(DISTINCT layer) 返回 PgArray，Jackson 序列化会穿透 JDBC 连接图导致 500；
        // 转为 Java List<String> 后再返回。
        String sql = layer == null
                ? "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers " +
                  "FROM traces.spans GROUP BY trace_id ORDER BY started_at DESC LIMIT ?"
                : "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers " +
                  "FROM traces.spans WHERE layer = ? GROUP BY trace_id ORDER BY started_at DESC LIMIT ?";
        var rows = layer == null ? jdbc.queryForList(sql, limit) : jdbc.queryForList(sql, layer, limit);
        List<Map<String, Object>> safe = new ArrayList<>();
        for (var row : rows) {
            Map<String, Object> item = new LinkedHashMap<>(row);
            Object layers = row.get("layers");
            if (layers instanceof java.sql.Array arr) {
                try {
                    item.put("layers", Arrays.asList((Object[]) arr.getArray()));
                } catch (java.sql.SQLException e) {
                    item.put("layers", List.of());
                }
            } else if (layers == null) {
                item.put("layers", List.of());
            }
            safe.add(item);
        }
        return Map.of("total", safe.size(), "items", safe);
    }

    @GetMapping("/traces/{traceId}")
    public Map<String, Object> spans(@PathVariable String traceId) {
        var rows = jdbc.queryForList("SELECT * FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
        return Map.of("trace_id", traceId, "total", rows.size(), "spans", rows);
    }

    @GetMapping("/traces/{traceId}/tree")
    public Map<String, Object> tree(@PathVariable String traceId) {
        var rows = jdbc.queryForList("SELECT span_id, parent_id, layer, kind, name, status, ts, duration_ms, attrs " +
                "FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
        List<Map<String, Object>> nodes = new ArrayList<>();
        Map<String, List<Map<String, Object>>> children = new HashMap<>();
        for (var row : rows) {
            Map<String, Object> node = new LinkedHashMap<>(row);
            node.put("children", new ArrayList<Map<String, Object>>());
            nodes.add(node);
            String parent = (String) row.get("parent_id");
            children.computeIfAbsent(parent == null ? "" : parent, k -> new ArrayList<>()).add(node);
        }
        for (var node : nodes) {
            String id = (String) node.get("span_id");
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> kids = (List<Map<String, Object>>) node.get("children");
            kids.addAll(children.getOrDefault(id, List.of()));
        }
        List<Map<String, Object>> roots = children.getOrDefault("", List.of());
        return Map.of("trace_id", traceId, "root_count", roots.size(), "tree", roots, "span_count", nodes.size());
    }

    @GetMapping("/traces/{traceId}/export")
    public String exportJsonl(@PathVariable String traceId) {
        var rows = jdbc.queryForList("SELECT * FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
        StringBuilder sb = new StringBuilder();
        for (var row : rows) {
            var clean = new LinkedHashMap<String, Object>();
            row.forEach((k, v) -> {
                if (v instanceof java.sql.Timestamp ts) clean.put(k, ts.toInstant().toString());
                else clean.put(k, v);
            });
            sb.append(new com.fasterxml.jackson.databind.ObjectMapper().valueToTree(clean)).append('\n');
        }
        return sb.toString();
    }

    @PostMapping("/traces/retention")
    public Map<String, Object> cleanup(@RequestParam(name="days", defaultValue="30") int days) {
        int deleted = jdbc.update("DELETE FROM traces.spans WHERE ts < NOW() - (? * INTERVAL '1 day')", days);
        return Map.of("deleted", deleted, "retention_days", days);
    }

    @GetMapping("/healthz") public Map<String, String> healthz() { return Map.of("status", "ok"); }
}
