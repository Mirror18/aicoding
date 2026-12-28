package com.aicoding.platform.common;

import java.util.List;

/** 业务异常：携带 HTTP 状态码、错误类型与码表 error.code。 */
public class ApiException extends RuntimeException {
    private final int status;
    private final String errorType;
    private final String errorCode;
    private final List<ApiErrorResponse.FieldError> details;

    public ApiException(int status, String errorType, String errorCode, String message) {
        this(status, errorType, errorCode, message, List.of());
    }

    public ApiException(int status, String errorType, String errorCode, String message,
                        List<ApiErrorResponse.FieldError> details) {
        super(message);
        this.status = status;
        this.errorType = errorType;
        this.errorCode = errorCode;
        this.details = details == null ? List.of() : details;
    }

    public int status() { return status; }
    public String errorType() { return errorType; }
    public String errorCode() { return errorCode; }
    public List<ApiErrorResponse.FieldError> details() { return details; }

    public static ApiException badRequest(String message) {
        return new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT", message);
    }
    public static ApiException notFound(String message) {
        return new ApiException(404, "not_found", "NOT_FOUND", message);
    }
    public static ApiException conflict(String message) {
        return new ApiException(409, "conflict", "CONFLICT", message);
    }
    public static ApiException forbidden(String message) {
        return new ApiException(403, "authorization_error", "PERMISSION_DENIED", message);
    }
}
