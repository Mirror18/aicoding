package com.aicoding.gateway;

import org.springframework.boot.autoconfigure.web.reactive.error.AbstractErrorWebExceptionHandler;
import org.springframework.boot.web.reactive.error.ErrorAttributes;
import org.springframework.context.ApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.server.RequestPredicates;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.RouterFunctions;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebInputException;
import reactor.core.publisher.Mono;

/** 网关级 4xx/5xx 统一错误包络（docs/api-conventions.md §1.3）。 */
@Component
@Order(-2)
public class GatewayErrorHandler extends AbstractErrorWebExceptionHandler {
    public GatewayErrorHandler(ErrorAttributes errorAttributes,
                                org.springframework.boot.autoconfigure.web.WebProperties webProperties,
                                ApplicationContext applicationContext,
                                org.springframework.http.codec.ServerCodecConfigurer codecConfigurer) {
        super(errorAttributes, webProperties.getResources(), applicationContext);
        setMessageWriters(codecConfigurer.getWriters());
        setMessageReaders(codecConfigurer.getReaders());
    }

    @Override
    protected RouterFunction<ServerResponse> getRoutingFunction(ErrorAttributes errorAttributes) {
        return RouterFunctions.route(RequestPredicates.all(), this::renderErrorResponse);
    }

    private Mono<ServerResponse> renderErrorResponse(ServerRequest request) {
        Throwable error = getError(request);
        String traceId = GatewayContract.traceId(request.headers().firstHeader("X-Trace-Id"));
        int status = 500;
        if (error instanceof ResponseStatusException rse) status = rse.getStatusCode().value();
        else if (error instanceof ServerWebInputException) status = 400;
        String code = status == 400 ? "INVALID_ARGUMENT"
                : status == 401 ? "UNAUTHENTICATED"
                : status == 403 ? "PERMISSION_DENIED"
                : status == 404 ? "NOT_FOUND"
                : status == 429 ? "RATE_LIMITED"
                : status == 503 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR";
        String message = status >= 500 ? "服务内部错误" : status == 503 ? "下游服务不可用" : "请求处理失败";
        String body = GatewayContract.errorBody(status, code, message, traceId);
        return ServerResponse.status(status)
                .header("X-Trace-Id", traceId)
                .header("Retry-After", status == 429 || status == 503 ? "60" : "0")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(body);
    }
}
