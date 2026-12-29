package com.aicoding.gateway;

import java.util.UUID;

/** 网关 Trace 标识：X-Trace-Id 与 W3C traceparent 的生成/透传。 */
public final class GatewayTrace {
    private GatewayTrace() {}

    public static String traceId(String incoming) {
        if (incoming != null && !incoming.isBlank()) return incoming;
        return "tr_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }

    public static String traceparent(String incoming, String traceId) {
        if (incoming != null && !incoming.isBlank()) return incoming;
        String hex = traceId.replaceAll("[^0-9a-fA-F]", "");
        if (hex.length() < 32) hex = (hex + "0123456789abcdef0123456789abcdef").substring(0, 32);
        return "00-" + hex.substring(0, 32) + "-0123456789abcdef-01";
    }
}
