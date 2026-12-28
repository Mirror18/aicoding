package com.aicoding.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.factory.AbstractGatewayFilterFactory;
import org.springframework.cloud.gateway.filter.GatewayFilter;
import org.reactivestreams.Publisher;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.core.io.buffer.DataBufferFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.http.server.reactive.ServerHttpResponseDecorator;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.zip.GZIPOutputStream;

/**
 * 网关响应规范化与增强（docs/api-conventions.md §1/§5）：
 * - 平台路径：统一包络、分页归一、错误码 37 项；
 * - 协议兼容路径（服务 + 路径显式豁免）：OpenAI 原生直通；
 * - GET JSON：GZip（>=1KB）、ETag / 304、fields 部分响应；
 * - 429/503 补 Retry-After，统一 Cache-Control。
 */
@Component
public class GatewayResponseGatewayFilterFactory extends AbstractGatewayFilterFactory<GatewayResponseGatewayFilterFactory.Config> {
    private final boolean normalizationEnabled;

    public GatewayResponseGatewayFilterFactory(
            @Value("${aicoding.gateway.normalization.enabled:true}") boolean normalizationEnabled) {
        super(Config.class);
        this.normalizationEnabled = normalizationEnabled;
    }

    public static class Config {}

    @Override
    public GatewayFilter apply(Config config) {
        return (exchange, chain) -> {
            var request = exchange.getRequest();
            String path = request.getPath().value();
            String method = request.getMethod().name();
            boolean nativePath = GatewayContract.isProtocolNative(path);
            String fields = request.getQueryParams().getFirst("fields");
            String ifNoneMatch = request.getHeaders().getFirst(HttpHeaders.IF_NONE_MATCH);
            String acceptEncoding = request.getHeaders().getFirst(HttpHeaders.ACCEPT_ENCODING);
            boolean wantsGzip = acceptEncoding != null && acceptEncoding.toLowerCase().contains("gzip");
            String traceId = GatewayContract.traceId(request.getHeaders().getFirst("X-Trace-Id"));

            ServerHttpResponse original = exchange.getResponse();
            DataBufferFactory factory = original.bufferFactory();
            ServerHttpResponseDecorator decorator = new ServerHttpResponseDecorator(original) {
                @Override
                public Mono<Void> writeWith(Publisher<? extends DataBuffer> body) {
                    return handle(body, 0);
                }

                @Override
                public Mono<Void> writeAndFlushWith(Publisher<? extends Publisher<? extends DataBuffer>> body) {
                    return Flux.from(body).flatMap(part -> handle(part, 0)).then();
                }

                private Mono<Void> handle(Publisher<? extends DataBuffer> body, int depth) {
                    if (!normalizationEnabled || depth > 0) {
                        return Flux.from(body).cast(DataBuffer.class).doOnNext(DataBufferUtils::release)
                                .then(original.writeWith(Flux.empty()));
                    }
                    return DataBufferUtils.join(Flux.from(body).cast(DataBuffer.class))
                            .flatMap(buffer -> {
                                byte[] raw = new byte[buffer.readableByteCount()];
                                buffer.read(raw);
                                DataBufferUtils.release(buffer);
                                int status = getStatusCode() != null ? getStatusCode().value() : 200;
                                String ct = getHeaders().getContentType() != null ? getHeaders().getContentType().toString() : "";
                                if (!nativePath && status != 204 && status != 304 && !ct.contains("text/event-stream")) {
                                    getHeaders().set("Cache-Control", "private, no-store");
                                    if ((status == 429 || status == 503) && !getHeaders().containsKey("Retry-After")) {
                                        getHeaders().set("Retry-After", "60");
                                    }
                                }
                                if (!ct.contains("application/json") || !"GET".equalsIgnoreCase(method) || status != 200) {
                                    return original.writeWith(Mono.just(factory.wrap(raw)));
                                }
                                String text = new String(raw, StandardCharsets.UTF_8);
                                String normalized = nativePath ? text : GatewayContract.normalizeEnvelope(text, traceId);
                                if (fields != null && !fields.isBlank()) normalized = sliceFields(normalized, fields);
                                byte[] out = normalized.getBytes(StandardCharsets.UTF_8);
                                String etag = "\"" + GatewayIdempotencyService.sha256(out).substring(0, 24) + "\"";
                                getHeaders().set("ETag", etag);
                                if (ifNoneMatch != null && ifNoneMatch.trim().equals(etag)) {
                                    setStatusCode(HttpStatus.NOT_MODIFIED);
                                    getHeaders().remove(HttpHeaders.CONTENT_LENGTH);
                                    getHeaders().remove("Content-Encoding");
                                    return original.writeWith(Flux.empty());
                                }
                                if (wantsGzip && out.length >= 1024) {
                                    try {
                                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                        try (GZIPOutputStream gz = new GZIPOutputStream(baos)) { gz.write(out); }
                                        out = baos.toByteArray();
                                        getHeaders().set("Content-Encoding", "gzip");
                                        getHeaders().set("Vary", "Accept-Encoding");
                                    } catch (Exception ignored) { }
                                }
                                getHeaders().setContentLength(out.length);
                                return original.writeWith(Mono.just(factory.wrap(out)));
                            });
                }
            };
            return chain.filter(exchange.mutate().response(decorator).build());
        };
    }

    private static String sliceFields(String json, String fields) {
        try {
            var node = new com.fasterxml.jackson.databind.ObjectMapper().readTree(json);
            if (!node.isObject()) return json;
            var obj = (com.fasterxml.jackson.databind.node.ObjectNode) node;
            Set<String> keep = Arrays.stream(fields.split(","))
                    .map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
            var target = obj.has("data") && obj.get("data").isObject()
                    ? (com.fasterxml.jackson.databind.node.ObjectNode) obj.get("data") : obj;
            List<String> remove = new ArrayList<>();
            var iter = target.fieldNames();
            while (iter.hasNext()) { String f = iter.next(); if (!keep.contains(f)) remove.add(f); }
            remove.forEach(target::remove);
            return obj.toString();
        } catch (Exception e) { return json; }
    }
}
