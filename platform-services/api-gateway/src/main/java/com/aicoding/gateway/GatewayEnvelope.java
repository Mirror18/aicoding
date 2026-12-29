package com.aicoding.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.stream.Collectors;

/** 平台统一包络归一化：成功/错误体、分页键归一、fields 裁剪与 JSON 转义。 */
public final class GatewayEnvelope {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String[] LIST_KEYS = {"keys", "runs", "workflows", "spaces", "tasks", "backends", "items"};

    private GatewayEnvelope() {}

    public static String errorBody(int status, String errorCode, String message, String traceId) {
        String code = errorCode != null ? errorCode : GatewayErrorCatalog.defaultCodeOf(status);
        int biz = GatewayErrorCatalog.codeOf(code, status);
        String type = GatewayErrorCatalog.typeOf(status);
        String safeMessage = status >= 500 ? type.replace('_', ' ') : (message == null ? "" : message);
        return "{\"code\":" + biz + ",\"message\":\"" + escape(safeMessage) + "\",\"error\":{\"type\":\"" + type
                + "\",\"code\":\"" + code + "\",\"details\":[]},\"data\":null,\"trace_id\":\"" + escape(traceId) + "\"}";
    }

    public static String successBody(Object rawJson, String traceId) {
        String body = rawJson == null || rawJson.toString().isBlank() ? "null" : rawJson.toString();
        return "{\"code\":0,\"message\":\"ok\",\"data\":" + body + ",\"trace_id\":\"" + escape(traceId) + "\"}";
    }

    /** fields 部分响应：仅保留 data 对象中的指定字段。 */
    public static String sliceFields(String json, String fields) {
        try {
            JsonNode node = MAPPER.readTree(json);
            if (!node.isObject()) return json;
            ObjectNode obj = (ObjectNode) node;
            var keep = Arrays.stream(fields.split(","))
                    .map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
            ObjectNode target = obj.has("data") && obj.get("data").isObject()
                    ? (ObjectNode) obj.get("data") : obj;
            Iterator<String> iter = target.fieldNames();
            List<String> remove = new ArrayList<>();
            while (iter.hasNext()) {
                String f = iter.next();
                if (!keep.contains(f)) remove.add(f);
            }
            remove.forEach(target::remove);
            return obj.toString();
        } catch (Exception e) {
            return json;
        }
    }

    /** 归一分页：把 data 里的 keys/runs/workflows/spaces/tasks 等列表键统一为 items。 */
    public static String normalizeEnvelope(String rawJson, String traceId) {
        try {
            JsonNode node = MAPPER.readTree(rawJson);
            if (!node.isObject()) return successBody(rawJson, traceId);
            if (node.has("code") && node.has("message") && node.has("data") && node.has("trace_id")) return rawJson;
            JsonNode data = node;
            if (node.has("data") && node.get("data").isObject()) data = node.get("data");
            if (data.isObject()) {
                ObjectNode obj = (ObjectNode) data;
                for (String k : LIST_KEYS) {
                    if (!obj.has(k) || !obj.get(k).isArray()) continue;
                    if (!obj.has("items")) obj.set("items", obj.get(k));
                    if (!obj.has("total")) obj.put("total", obj.get(k).size());
                    if (!obj.has("limit")) obj.put("limit", 100);
                    if (!obj.has("has_more")) obj.put("has_more", false);
                    if (!obj.has("cursor")) obj.putNull("cursor");
                    break;
                }
                Iterator<String> fields = obj.fieldNames();
                while (fields.hasNext()) {
                    String f = fields.next();
                    if (f.contains("Timestamp")) obj.putNull(f);
                }
            }
            return successBody(MAPPER.writeValueAsString(data), traceId);
        } catch (Exception e) {
            return successBody(rawJson, traceId);
        }
    }

    public static String escape(String s) {
        return s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ");
    }
}
