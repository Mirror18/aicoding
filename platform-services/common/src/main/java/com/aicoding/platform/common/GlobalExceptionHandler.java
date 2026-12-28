package com.aicoding.platform.common;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import java.util.ArrayList;
import java.util.List;

/** 全局异常映射：所有错误统一为 ApiErrorResponse 包络，禁止堆栈外泄。 */
@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiErrorResponse> handleApi(ApiException e) {
        return ResponseEntity.status(e.status())
                .body(ApiErrorResponse.of(e.status(), e.errorType(), e.errorCode(), e.getMessage(), e.details()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(MethodArgumentNotValidException e) {
        List<ApiErrorResponse.FieldError> fields = new ArrayList<>();
        e.getBindingResult().getFieldErrors().forEach(fe -> fields.add(new ApiErrorResponse.FieldError(
                fe.getField(), "invalid_value", fe.getDefaultMessage() == null ? "invalid" : fe.getDefaultMessage())));
        return ResponseEntity.badRequest().body(ApiErrorResponse.of(400, "invalid_request_error",
                "INVALID_ARGUMENT", "请求参数校验失败", fields));
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MissingServletRequestParameterException.class,
            MethodArgumentTypeMismatchException.class, IllegalArgumentException.class})
    public ResponseEntity<ApiErrorResponse> handleBadInput(Exception e) {
        String code = e instanceof HttpMessageNotReadableException ? "MALFORMED_JSON" : "INVALID_ARGUMENT";
        return ResponseEntity.badRequest().body(ApiErrorResponse.simple(400, "invalid_request_error",
                code, "请求参数格式非法或缺失"));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMediaType(HttpMediaTypeNotSupportedException e) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .body(ApiErrorResponse.simple(415, "invalid_request_error", "UNSUPPORTED_MEDIA_TYPE",
                        "不支持的 Content-Type"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMethod(HttpRequestMethodNotSupportedException e) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .body(ApiErrorResponse.simple(405, "invalid_request_error", "METHOD_NOT_ALLOWED",
                        "不支持的 HTTP 方法"));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiErrorResponse> handleUploadSize(MaxUploadSizeExceededException e) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(ApiErrorResponse.simple(413, "invalid_request_error", "PAYLOAD_TOO_LARGE",
                        "上传文件超过大小限制"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleUnexpected(Exception e, HttpServletRequest request) {
        log.error("Unhandled error on {} {}", request.getMethod(), request.getRequestURI(), e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiErrorResponse.simple(500, "internal_error", "INTERNAL_ERROR", "服务内部错误"));
    }
}
