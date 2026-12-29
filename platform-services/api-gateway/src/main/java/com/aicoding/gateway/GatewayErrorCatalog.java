package com.aicoding.gateway;

import org.springframework.http.HttpStatus;

/** 网关错误码目录：与 docs/api-error-codes.md、ApiErrorResponse.java 一一对应。 */
public final class GatewayErrorCatalog {
    private GatewayErrorCatalog() {}

    public static int codeOf(String errorCode, int httpStatus) {
        return GatewayContract.ERROR_CODES.getOrDefault(errorCode, httpStatus * 100);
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

    public static HttpStatus statusOf(int code) {
        HttpStatus resolved = HttpStatus.resolve(code);
        return resolved != null ? resolved : HttpStatus.INTERNAL_SERVER_ERROR;
    }
}
