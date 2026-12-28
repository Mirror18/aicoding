package com.aicoding.gateway;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class GatewayContractTest {
    @Test
    void protocolNativeExemptionsAreServiceScoped() {
        assertTrue(GatewayContract.isProtocolNative("/v1/chat/completions"));
        assertTrue(GatewayContract.isProtocolNative("/api/l1/v1/chat/completions"));
        assertTrue(GatewayContract.isProtocolNative("/api/l1/v1/models"));
        assertTrue(GatewayContract.isProtocolNative("/api/l0/v1/embeddings"));
        assertFalse(GatewayContract.isProtocolNative("/api/l2/v1/models"));
        assertFalse(GatewayContract.isProtocolNative("/api/l4/v1/chat/completions"));
        assertFalse(GatewayContract.isProtocolNative("/api/l1/admin/keys"));
        assertFalse(GatewayContract.isProtocolNative("/api/traces"));
    }

    @Test
    void envelopeAndErrorCodeTable() {
        String ok = GatewayContract.normalizeEnvelope("{\"runs\":[{\"id\":\"r1\"}]}", "tr_1");
        assertTrue(ok.contains("\"code\":0"));
        assertTrue(ok.contains("\"items\""));
        assertTrue(ok.contains("\"has_more\":false"));
        assertTrue(ok.contains("\"trace_id\":\"tr_1\""));

        String already = "{\"code\":0,\"message\":\"ok\",\"data\":{},\"trace_id\":\"tr_2\"}";
        assertEquals(already, GatewayContract.normalizeEnvelope(already, "tr_2"));

        String err = GatewayContract.errorBody(409, "IDEMPOTENCY_CONFLICT", "冲突", "tr_3");
        assertTrue(err.contains("\"code\":40903"));
        assertTrue(err.contains("\"error\":{\"type\":\"conflict\",\"code\":\"IDEMPOTENCY_CONFLICT\""));
        assertEquals(40000, GatewayContract.codeOf("INVALID_ARGUMENT", 400));
        assertEquals(40100, GatewayContract.codeOf("UNAUTHENTICATED", 401));
        assertEquals(40302, GatewayContract.codeOf("TENANT_MISMATCH", 403));
    }

    @Test
    void traceContextPropagation() {
        assertEquals("tr_abc", GatewayContract.traceId("tr_abc"));
        String tp = GatewayContract.traceparent(null, "tr_0123456789abcdef");
        assertTrue(tp.startsWith("00-0123456789abcdef"));
        assertEquals("00-0123456789abcdef0123456789abcdef-0123456789abcdef-01", tp);
    }
}
