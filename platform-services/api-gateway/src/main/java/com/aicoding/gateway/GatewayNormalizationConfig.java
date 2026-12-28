package com.aicoding.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.factory.rewrite.ModifyResponseBodyGatewayFilterFactory;
import org.springframework.cloud.gateway.route.RouteLocator;
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPOutputStream;

/**
 * 网关统一入参/出参规范化（复用 Spring Cloud Gateway 官方 ModifyResponseBodyGatewayFilterFactory）：
 * - 平台路径：统一包络、分页归一、错误码 37 项、ETag/304/GZip/fields；
 * - 协议兼容路径（服务 + 路径显式豁免）：OpenAI 原生直通。
 */
@Configuration
public class GatewayNormalizationConfig {
    private static final String DEDUPE_HEADERS = "Access-Control-Allow-Origin Access-Control-Allow-Credentials "
            + "Access-Control-Allow-Methods Access-Control-Allow-Headers Access-Control-Expose-Headers";
    private final ModifyResponseBodyGatewayFilterFactory modifyResponseBody;
    private final boolean enabled;

    public GatewayNormalizationConfig(ModifyResponseBodyGatewayFilterFactory modifyResponseBody,
                                      @Value("${aicoding.gateway.normalization.enabled:true}") boolean enabled,
                                      @Value("${aicoding.gateway.ops-uri:${AICODING_OPS_URI:http://ops:8090}}") String opsUri) {
        this.modifyResponseBody = modifyResponseBody;
        this.enabled = enabled;
        this.opsUri = opsUri;
    }
    private final String opsUri;
    @Value("${aicoding.l1-admin-token:${AICODING_L1_ADMIN_TOKEN:local-l1-admin-token}}") private String l1AdminToken;

    /** 以官方 RewriteFunction 对下游响应体做统一包络；作为 route 级 default filter 注入。 */
    public org.springframework.cloud.gateway.filter.GatewayFilter normalizationFilter() {
        var config = new ModifyResponseBodyGatewayFilterFactory.Config();
        config.setInClass(String.class);
        config.setOutClass(String.class);
        config.setRewriteFunction(String.class, String.class, (exchange, body) -> Mono.just(rewrite(exchange, body)));
        return modifyResponseBody.apply(config);
    }

    /** 为每个网关路由附加官方 ModifyResponseBody 过滤器（不改 application.yml 路由表）。 */
    @Bean
    public RouteLocator normalizedRouteLocator(RouteLocatorBuilder builder) {
        var filter = normalizationFilter();
        return builder.routes()
                .route("auth", r -> r.path("/auth/**")
                        .filters(f -> f.stripPrefix(1).removeRequestHeader("Cookie").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter))
                        .uri("lb://auth-service"))
                .route("auth-oidc", r -> r.path("/oauth2/**", "/userinfo", "/.well-known/**")
                        .filters(f -> f.removeRequestHeader("Cookie").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter))
                        .uri("lb://auth-service"))
                .route("trace", r -> r.path("/api/traces/**").filters(f -> f.dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://trace-service"))
                .route("storage", r -> r.path("/api/storage/**").filters(f -> f.dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://storage-service"))
                .route("audit", r -> r.path("/api/audit/**", "/api/platform/**").filters(f -> f.dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://audit-service"))
                .route("ops", r -> r.path("/api/ops/**")
                        .filters(f -> f.rewritePath("/api/ops/(?<segment>.*)", "/ops/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter))
                        .uri(opsUri))
                .route("l1-admin", r -> r.path("/api/l1/admin/**")
                        .filters(f -> f.rewritePath("/api/l1/admin/(?<segment>.*)", "/admin/${segment}")
                                .setRequestHeader("Authorization", "Bearer " + l1AdminToken).dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter))
                        .uri("lb://l1-gateway"))
                .route("l1-data", r -> r.path("/api/l1/**", "/v1/**").filters(f -> f.rewritePath("/api/l1/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l1-gateway"))
                .route("l2", r -> r.path("/api/l2/**").filters(f -> f.rewritePath("/api/l2/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l2-agent"))
                .route("l3", r -> r.path("/api/l3/**").filters(f -> f.rewritePath("/api/l3/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l3-workflow"))
                .route("l4", r -> r.path("/api/l4/**").filters(f -> f.rewritePath("/api/l4/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l4-app"))
                .route("l5", r -> r.path("/api/l5/**").filters(f -> f.rewritePath("/api/l5/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l5-eval"))
                .route("l0", r -> r.path("/api/l0/**").filters(f -> f.rewritePath("/api/l0/(?<segment>.*)", "/${segment}").dedupeResponseHeader(DEDUPE_HEADERS, "RETAIN_FIRST").filter(filter)).uri("lb://l0-inference"))
                .build();
    }

    public String rewrite(ServerWebExchange exchange, String body) {
        if (!enabled || body == null) return body;
        var request = exchange.getRequest();
        var response = exchange.getResponse();
        String path = request.getPath().value();
        String method = request.getMethod().name();
        if (GatewayContract.isProtocolNative(path)) return body;
        int status = response.getStatusCode() != null ? response.getStatusCode().value() : 200;
        String ct = response.getHeaders().getContentType() != null ? response.getHeaders().getContentType().toString() : "";
        if (status == 204 || status == 304 || ct.contains("text/event-stream")) return body;

        response.getHeaders().set("Cache-Control", "private, no-store");
        if ((status == 429 || status == 503) && !response.getHeaders().containsKey("Retry-After")) {
            response.getHeaders().set("Retry-After", "60");
        }
        if (!ct.contains("application/json") || !"GET".equalsIgnoreCase(method) || status != 200) return body;

        String traceId = GatewayContract.traceId(request.getHeaders().getFirst("X-Trace-Id"));
        String normalized = GatewayContract.normalizeEnvelope(body, traceId);
        String fields = request.getQueryParams().getFirst("fields");
        if (fields != null && !fields.isBlank()) normalized = GatewayContract.sliceFields(normalized, fields);

        byte[] out = normalized.getBytes(StandardCharsets.UTF_8);
        String etag = "\"" + GatewayIdempotencyService.sha256(out).substring(0, 24) + "\"";
        response.getHeaders().set("ETag", etag);
        String ifNoneMatch = request.getHeaders().getFirst(HttpHeaders.IF_NONE_MATCH);
        if (ifNoneMatch != null && ifNoneMatch.trim().equals(etag)) {
            response.setStatusCode(HttpStatus.NOT_MODIFIED);
            response.getHeaders().remove(HttpHeaders.CONTENT_LENGTH);
            return "";
        }
        String accept = request.getHeaders().getFirst(HttpHeaders.ACCEPT_ENCODING);
        if (accept != null && accept.toLowerCase().contains("gzip") && out.length >= 1024) {
            try (ByteArrayOutputStream baos = new ByteArrayOutputStream();
                 GZIPOutputStream gz = new GZIPOutputStream(baos)) {
                gz.write(out);
                gz.finish();
                out = baos.toByteArray();
                response.getHeaders().set("Content-Encoding", "gzip");
                response.getHeaders().set("Vary", "Accept-Encoding");
            } catch (Exception ignored) { }
        }
        response.getHeaders().remove(HttpHeaders.CONTENT_LENGTH);
        return new String(out, StandardCharsets.ISO_8859_1);
    }
}
