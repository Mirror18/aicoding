package com.aicoding.trace;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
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
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit,
            @RequestParam(name = "layer", required = false) String layer) {
        RequestContext.requireRole("admin", "operator");
        int effectiveLimit = Math.min(limit, 1000);
        String sql = layer == null
                ? "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers " +
                  "FROM traces.spans GROUP BY trace_id ORDER BY started_at DESC LIMIT ?"
                : "SELECT trace_id, MIN(ts) AS started_at, COUNT(*) AS span_count, ARRAY_AGG(DISTINCT layer) AS layers " +
                  "FROM traces.spans WHERE layer = ? GROUP BY trace_id ORDER BY started_at DESC LIMIT ?";
        var rows = layer == null ? jdbc.queryForList(sql, effectiveLimit) : jdbc.queryForList(sql, layer, effectiveLimit);
        List<Map<String, Object>> safe = new ArrayList<>();
        for (var row : rows) {
            Map<String, Object> item = new LinkedHashMap<>(row);
            Object layers = row.get("layers");
            if (layers instanceof java.sql.Array arr) {
                try { item.put("layers", Arrays.asList((Object[]) arr.getArray())); }
                catch (java.sql.SQLException e) { item.put("layers", List.of()); }
            } else if (layers == null) {
                item.put("layers", List.of());
            }
            safe.add(item);
        }
        return ApiResponse.ok(PageData.of(safe, (long) safe.size(), effectiveLimit, null, false));
    }

    @GetMapping("/traces/{traceId}")
    public ApiResponse<Map<String, Object>> spans(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
        var rows = jdbc.queryForList("SELECT * FROM traces.spans WHERE trace_id = ? ORDER BY ts ASC", traceId);
        return ApiResponse.ok(Map.of("trace_id", traceId, "total", rows.size(), "spans", rows));
    }

    @GetMapping("/traces/{traceId}/tree")
    public ApiResponse<Map<String, Object>> tree(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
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
        return ApiResponse.ok(Map.of("trace_id", traceId, "root_count", roots.size(), "tree", roots, "span_count", nodes.size()));
    }

    @GetMapping("/traces/{traceId}/export")
    public ApiResponse<String> exportJsonl(@PathVariable String traceId) {
        RequestContext.requireRole("admin", "operator");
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
        return ApiResponse.ok(sb.toString());
    }

    @PostMapping("/traces/retention")
    public ApiResponse<Map<String, Object>> cleanup(
            @RequestParam(name = "days", defaultValue = "30") @Min(0) @Max(3650) int days) {
        RequestContext.requireRole("admin");
        int deleted = jdbc.update("DELETE FROM traces.spans WHERE ts < NOW() - (? * INTERVAL '1 day')", days);
        return ApiResponse.ok(Map.of("deleted", deleted, "retention_days", days));
    }

    @GetMapping("/healthz") public ApiResponse<Map<String, String>> healthz() { return ApiResponse.ok(Map.of("status", "ok")); }
}
