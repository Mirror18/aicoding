package com.aicoding.platform.common;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.HashMap;
import java.util.Map;

/** 统一成功响应包络：{"code":0,"message":"ok","data":<T>,"trace_id":"..."}。 */
@JsonInclude(JsonInclude.Include.ALWAYS)
public record ApiResponse<T>(int code, String message, T data, String trace_id) {
    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(0, "ok", data, RequestContext.traceId());
    }

    public static ApiResponse<Map<String, Object>> okEmpty() {
        return ok(new HashMap<>());
    }

    /** 兼容旧接口返回 Map 的便捷构造。 */
    public static ApiResponse<Map<String, Object>> okMap(Map<String, Object> data) {
        return ok(data);
    }
}
