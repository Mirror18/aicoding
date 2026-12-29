package com.aicoding.trace;

import com.aicoding.platform.common.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Trace 查询/导出/保留期清理/ingest 业务逻辑。 */
@Service
public class TraceService {
    private static final Logger log = LoggerFactory.getLogger(TraceService.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final TraceRepository repo;
    private final int defaultRetentionDays;

    public TraceService(TraceRepository repo,
                        @Value("${aicoding.trace.retention-days:30}") int defaultRetentionDays) {
        this.repo = repo;
        this.defaultRetentionDays = defaultRetentionDays;
    }

    public List<Map<String, Object>> listTraces(int limit, String layer) {
        int effectiveLimit = Math.min(limit, 1000);
        List<Map<String, Object>> safe = new ArrayList<>();
        for (var row : repo.listTraces(effectiveLimit, layer)) {
            Map<String, Object> item = new LinkedHashMap<>(row);
            Object layers = row.get("layers");
            if (layers instanceof Array arr) {
                try {
                    item.put("layers", Arrays.asList((Object[]) arr.getArray()));
                } catch (SQLException e) {
                    item.put("layers", List.of());
                }
            } else if (layers == null) {
                item.put("layers", List.of());
            }
            safe.add(item);
        }
        return safe;
    }

    public Map<String, Object> events(int limit, int offset, String traceId, String layer, String status, String kind) {
        int effectiveLimit = Math.min(limit, 1000);
        StringBuilder where = new StringBuilder(" WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (traceId != null && !traceId.isBlank()) { where.append(" AND trace_id = ?"); args.add(traceId); }
        if (layer != null && !layer.isBlank()) { where.append(" AND UPPER(layer) = UPPER(?)"); args.add(layer); }
        if (status != null && !status.isBlank()) { where.append(" AND status = ?"); args.add(status); }
        if (kind != null && !kind.isBlank()) { where.append(" AND kind = ?"); args.add(kind); }
        var rows = repo.listEvents(where.toString(), args, effectiveLimit + 1, offset);
        boolean hasMore = rows.size() > effectiveLimit;
        if (hasMore) rows = new ArrayList<>(rows.subList(0, effectiveLimit));
        Map<String, Map<String, Map<String, String>>> attrCache = new HashMap<>();
        List<Map<String, Object>> items = new ArrayList<>();
        for (var row : rows) {
            String tid = String.valueOf(row.get("trace_id"));
            String sid = String.valueOf(row.get("span_id"));
            var attrs = attrCache.computeIfAbsent(tid, repo::loadSpanAttributes).getOrDefault(sid, Map.of());
            Map<String, Object> item = new LinkedHashMap<>();
            Object ts = row.get("ts");
            item.put("ts", ts instanceof Timestamp t ? t.toInstant().toString() : ts);
            item.put("trace_id", tid);
            item.put("span_id", sid);
            item.put("parent_id", row.get("parent_id"));
            item.put("layer", row.get("layer"));
            item.put("service", row.get("service"));
            item.put("kind", row.get("kind"));
            item.put("name", row.get("name"));
            item.put("status", row.get("status"));
            item.put("latency_ms", row.get("duration_ms"));
            for (String key : List.of("model", "input_tokens", "output_tokens", "cost_usd", "error")) {
                if (attrs.containsKey(key)) item.put(key, coerceAttr(key, attrs.get(key)));
            }
            item.put("attrs", attrs);
            items.add(item);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("limit", effectiveLimit);
        out.put("offset", offset);
        out.put("returned", items.size());
        out.put("has_more", hasMore);
        out.put("files", List.of());
        return out;
    }

    public Map<String, Object> spans(String traceId) {
        var rows = repo.findSpans(traceId);
        return Map.of("trace_id", traceId, "total", rows.size(), "spans", rows);
    }

    public Map<String, Object> tree(String traceId) {
        var rows = repo.findTreeRows(traceId);
        Map<String, Map<String, String>> attrsBySpan = repo.loadSpanAttributes(traceId);
        List<Map<String, Object>> nodes = new ArrayList<>();
        Map<String, List<Map<String, Object>>> children = new HashMap<>();
        for (var row : rows) {
            Map<String, Object> node = new LinkedHashMap<>(row);
            String spanId = (String) row.get("span_id");
            node.put("attrs", attrsBySpan.getOrDefault(spanId, Map.of()));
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

    public String exportJsonl(String traceId) {
        var rows = repo.findSpans(traceId);
        Map<String, Map<String, String>> attrsBySpan = repo.loadSpanAttributes(traceId);
        StringBuilder sb = new StringBuilder();
        for (var row : rows) {
            var clean = new LinkedHashMap<String, Object>();
            row.forEach((k, v) -> clean.put(k, v instanceof Timestamp ts ? ts.toInstant().toString() : v));
            String spanId = (String) row.get("span_id");
            clean.put("attrs", attrsBySpan.getOrDefault(spanId, Map.of()));
            sb.append(MAPPER.valueToTree(clean)).append('\n');
        }
        return sb.toString();
    }

    public Map<String, Object> cleanup(Integer days) {
        int effective = days == null ? defaultRetentionDays : days;
        if (effective < 0 || effective > 3650) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT", "days 须在 0–3650 之间");
        }
        int deleted = repo.deleteOlderThan(effective);
        return Map.of("deleted", deleted, "retention_days", effective);
    }

    public void scheduledCleanup() {
        try {
            int deleted = repo.deleteOlderThan(defaultRetentionDays);
            int orphanAttrs = repo.deleteOrphanAttributes();
            if (deleted > 0 || orphanAttrs > 0) {
                log.info("trace retention cleanup: spans={}, orphan_attrs={}, retention_days={}",
                        deleted, orphanAttrs, defaultRetentionDays);
            }
        } catch (Exception e) {
            log.warn("event=degrade component=trace_retention reason=cleanup_failed error={}", e.getMessage());
        }
    }

    public Map<String, Object> ingest(JsonNode body) {
        var items = body.isArray() ? body : JsonNodeFactory.instance.arrayNode().add(body);
        int inserted = 0;
        for (var node : items) {
            String traceId = text(node, "trace_id", null);
            String spanId = text(node, "span_id", null);
            if (traceId == null || spanId == null) continue;
            String layer = text(node, "layer", "PLATFORM");
            String service = text(node, "service", "platform");
            String kind = text(node, "kind", "http");
            String name = text(node, "name", "http");
            String status = text(node, "status", "ok");
            String ts = text(node, "ts", null);
            Double durationMs = node.hasNonNull("duration_ms") ? node.get("duration_ms").asDouble()
                    : (node.hasNonNull("latency_ms") ? node.get("latency_ms").asDouble() : null);
            inserted += repo.insertSpan(traceId, spanId, text(node, "parent_id", null),
                    layer, service, kind, name, status, ts, durationMs);
        }
        return Map.of("ingested", inserted);
    }

    private static Object coerceAttr(String key, String value) {
        if (value == null) return null;
        try {
            return switch (key) {
                case "input_tokens", "output_tokens" -> Long.parseLong(value);
                case "cost_usd" -> Double.parseDouble(value);
                default -> value;
            };
        } catch (Exception e) {
            return value;
        }
    }

    private static String text(JsonNode node, String field, String fallback) {
        var v = node.get(field);
        if (v == null || v.isNull()) return fallback;
        String s = v.asText();
        return s == null || s.isBlank() ? fallback : s;
    }
}
