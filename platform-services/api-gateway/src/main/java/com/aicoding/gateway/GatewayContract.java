package com.aicoding.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;

import java.util.Iterator;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 网关统一契约核心（docs/api-conventions.md §0/§1/§5）：
 * - 协议兼容豁免按「服务 + 路径」显式声明（与 admin/src/shared/api/client.ts 同源）；
 * - 平台统一包络、分页归一、错误码（37 项，见 docs/api-error-codes.md）。
 */
public final class GatewayContract {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Pattern VAR = Pattern.compile("\\{[^}]+}");

    /** 服务前缀 -> 协议兼容路径模板（相对网关路径，不含服务前缀）。 */
    private static final Map<String, java.util.List<String>> PROTOCOL_NATIVE = Map.of(
            "/api/l0", java.util.List.of("/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"),
            "/api/l1", java.util.List.of("/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank"),
            "/v1", java.util.List.of("/v1/chat/completions", "/v1/models", "/v1/embeddings", "/v1/count_tokens", "/v1/rerank")
    );

    /** 与 docs/api-error-codes.md、ApiErrorResponse.java 一一对应。 */
    private static final Map<String, Integer> ERROR_CODES = Map.ofEntries(
            Map.entry("INVALID_ARGUMENT", 40000), Map.entry("MALFORMED_JSON", 40001),
            Map.entry("INVALID_ENUM", 40002), Map.entry("OUT_OF_RANGE", 40003),
            Map.entry("MISSING_FIELD", 40004), Map.entry("INVALID_FILE_PATH", 40005),
            Map.entry("WORKDIR_NOT_FOUND", 40006), Map.entry("UNAUTHENTICATED", 40100),
            Map.entry("INVALID_TOKEN", 40101), Map.entry("TOKEN_EXPIRED", 40102),
            Map.entry("INVALID_API_KEY", 40103), Map.entry("INVALID_CREDENTIALS", 40104),
            Map.entry("INVALID_REFRESH_TOKEN", 40105), Map.entry("PERMISSION_DENIED", 40300),
            Map.entry("ADMIN_REQUIRED", 40301), Map.entry("TENANT_MISMATCH", 40302),
            Map.entry("NOT_FOUND", 40400), Map.entry("USER_NOT_FOUND", 40401),
            Map.entry("SPACE_NOT_FOUND", 40402), Map.entry("RUN_NOT_FOUND", 40403),
            Map.entry("OBJECT_NOT_FOUND", 40404), Map.entry("THREAD_NOT_FOUND", 40405),
            Map.entry("CONFLICT", 40900), Map.entry("USERNAME_EXISTS", 40901),
            Map.entry("INVALID_STATE_TRANSITION", 40902), Map.entry("IDEMPOTENCY_CONFLICT", 40903),
            Map.entry("PRECONDITION_FAILED", 41200), Map.entry("PAYLOAD_TOO_LARGE", 41300),
            Map.entry("UNSUPPORTED_MEDIA_TYPE", 41500), Map.entry("UNPROCESSABLE_ENTITY", 42200),
            Map.entry("RATE_LIMITED", 42900), Map.entry("QUOTA_EXCEEDED", 42901),
            Map.entry("INTERNAL_ERROR", 50000), Map.entry("UPSTREAM_UNAVAILABLE", 50200),
            Map.entry("BAD_GATEWAY", 50201), Map.entry("SERVICE_UNAVAILABLE", 50300),
            Map.entry("UPSTREAM_TIMEOUT", 50400)
    );

    private GatewayContract() {}

    /** 协议兼容豁免按服务 + 路径显式判断。 */
    public static boolean isProtocolNative(String gatewayPath) {
        for (var entry : PROTOCOL_NATIVE.entrySet()) {
            String prefix = entry.getKey();
            if (!gatewayPath.equals(prefix) && !gatewayPath.startsWith(prefix + "/")) continue;
            String tail = prefix.equals("/v1") ? gatewayPath : gatewayPath.substring(prefix.length());
            for (String pattern : entry.getValue()) {
                String regex = "^" + VAR.matcher(pattern).replaceAll("[^/]+") + "$";
                if (Pattern.compile(regex).matcher(tail).matches()) return true;
            }
        }
        return false;
    }

    public static int codeOf(String errorCode, int httpStatus) {
        return ERROR_CODES.getOrDefault(errorCode, httpStatus * 100);
    }

    public static String typeOf(int status) {
        if (status >= 500) return "internal_error";
        return switch (status) {
            case 401 -> "authentication_error";
            case 403 -> "authorization_error";
            case 404 -> "not_found";
            case 409 -> "conflict";
            case 412 -> "precondition_error";
            case 429 -> "rate_limit_error";
            case 502, 504 -> "upstream_error";
            case 503 -> "unavailable_error";
            default -> "invalid_request_error";
        };
    }

    public static String defaultCodeOf(int status) {
        return switch (status) {
            case 400 -> "INVALID_ARGUMENT";
            case 401 -> "UNAUTHENTICATED";
            case 403 -> "PERMISSION_DENIED";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            case 412 -> "PRECONDITION_FAILED";
            case 413 -> "PAYLOAD_TOO_LARGE";
            case 415 -> "UNSUPPORTED_MEDIA_TYPE";
            case 422 -> "INVALID_ARGUMENT";
            case 429 -> "RATE_LIMITED";
            case 500 -> "INTERNAL_ERROR";
            case 502 -> "UPSTREAM_UNAVAILABLE";
            case 503 -> "SERVICE_UNAVAILABLE";
            case 504 -> "UPSTREAM_TIMEOUT";
            default -> "INTERNAL_ERROR";
        };
    }

    public static String errorBody(int status, String errorCode, String message, String traceId) {
        String code = errorCode != null ? errorCode : defaultCodeOf(status);
        int biz = codeOf(code, status);
        String type = typeOf(status);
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
            var node = MAPPER.readTree(json);
            if (!node.isObject()) return json;
            var obj = (com.fasterxml.jackson.databind.node.ObjectNode) node;
            var keep = java.util.Arrays.stream(fields.split(","))
                    .map(String::trim).filter(s -> !s.isEmpty()).collect(java.util.stream.Collectors.toSet());
            var target = obj.has("data") && obj.get("data").isObject()
                    ? (com.fasterxml.jackson.databind.node.ObjectNode) obj.get("data") : obj;
            var iter = target.fieldNames();
            java.util.List<String> remove = new java.util.ArrayList<>();
            while (iter.hasNext()) { String f = iter.next(); if (!keep.contains(f)) remove.add(f); }
            remove.forEach(target::remove);
            return obj.toString();
        } catch (Exception e) { return json; }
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
                var obj = (com.fasterxml.jackson.databind.node.ObjectNode) data;
                String[] listKeys = {"keys", "runs", "workflows", "spaces", "tasks", "backends", "items"};
                for (String k : listKeys) {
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

    public static String traceId(String incoming) {
        if (incoming != null && !incoming.isBlank()) return incoming;
        return "tr_" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }

    public static String traceparent(String incoming, String traceId) {
        if (incoming != null && !incoming.isBlank()) return incoming;
        String hex = traceId.replaceAll("[^0-9a-fA-F]", "");
        if (hex.length() < 32) hex = (hex + "0123456789abcdef0123456789abcdef").substring(0, 32);
        return "00-" + hex.substring(0, 32) + "-0123456789abcdef-01";
    }

    public static HttpStatus statusOf(int code) {
        return HttpStatus.resolve(code) != null ? HttpStatus.resolve(code) : HttpStatus.INTERNAL_SERVER_ERROR;
    }
}
