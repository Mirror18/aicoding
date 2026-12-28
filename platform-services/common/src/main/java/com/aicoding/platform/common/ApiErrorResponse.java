package com.aicoding.platform.common;

import java.util.List;
import java.util.Map;

/** 统一错误响应包络：非零整数 code + error.code 字符串（见 docs/api-error-codes.md）。 */
public record ApiErrorResponse(
        int code,
        String message,
        ErrorDetail error,
        Object data,
        String trace_id
) {
    public record ErrorDetail(String type, String code, List<FieldError> details) {}

    public record FieldError(String field, String reason, String message) {}

    /** 与 docs/api-error-codes.md 一一对应的整数码表。 */
    private static final Map<String, Integer> CODES = Map.ofEntries(
            Map.entry("INVALID_ARGUMENT", 40000),
            Map.entry("MALFORMED_JSON", 40001),
            Map.entry("INVALID_ENUM", 40002),
            Map.entry("OUT_OF_RANGE", 40003),
            Map.entry("MISSING_FIELD", 40004),
            Map.entry("INVALID_FILE_PATH", 40005),
            Map.entry("WORKDIR_NOT_FOUND", 40006),
            Map.entry("UNAUTHENTICATED", 40100),
            Map.entry("INVALID_TOKEN", 40101),
            Map.entry("TOKEN_EXPIRED", 40102),
            Map.entry("INVALID_API_KEY", 40103),
            Map.entry("INVALID_CREDENTIALS", 40104),
            Map.entry("INVALID_REFRESH_TOKEN", 40105),
            Map.entry("PERMISSION_DENIED", 40300),
            Map.entry("ADMIN_REQUIRED", 40301),
            Map.entry("TENANT_MISMATCH", 40302),
            Map.entry("NOT_FOUND", 40400),
            Map.entry("USER_NOT_FOUND", 40401),
            Map.entry("SPACE_NOT_FOUND", 40402),
            Map.entry("RUN_NOT_FOUND", 40403),
            Map.entry("OBJECT_NOT_FOUND", 40404),
            Map.entry("THREAD_NOT_FOUND", 40405),
            Map.entry("CONFLICT", 40900),
            Map.entry("USERNAME_EXISTS", 40901),
            Map.entry("INVALID_STATE_TRANSITION", 40902),
            Map.entry("IDEMPOTENCY_CONFLICT", 40903),
            Map.entry("PRECONDITION_FAILED", 41200),
            Map.entry("PAYLOAD_TOO_LARGE", 41300),
            Map.entry("UNSUPPORTED_MEDIA_TYPE", 41500),
            Map.entry("UNPROCESSABLE_ENTITY", 42200),
            Map.entry("RATE_LIMITED", 42900),
            Map.entry("QUOTA_EXCEEDED", 42901),
            Map.entry("INTERNAL_ERROR", 50000),
            Map.entry("UPSTREAM_UNAVAILABLE", 50200),
            Map.entry("BAD_GATEWAY", 50201),
            Map.entry("SERVICE_UNAVAILABLE", 50300),
            Map.entry("UPSTREAM_TIMEOUT", 50400)
    );

    public static int codeOf(String errorCode, int httpStatus) {
        return CODES.getOrDefault(errorCode, httpStatus * 100);
    }

    public static ApiErrorResponse of(int httpStatus, String errorType, String errorCode,
                                      String message, List<FieldError> details) {
        return new ApiErrorResponse(codeOf(errorCode, httpStatus), message,
                new ErrorDetail(errorType, errorCode, details == null ? List.of() : details),
                null, RequestContext.traceId());
    }

    public static ApiErrorResponse simple(int httpStatus, String errorType, String errorCode, String message) {
        return of(httpStatus, errorType, errorCode, message, List.of());
    }
}
