package com.aicoding.platform.common;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ApiConventionsTest {
    @AfterEach
    void tearDown() {
        RequestContextFilter.clearForTest();
    }

    @Test
    void successEnvelopeHasRequiredFields() {
        ApiResponse<String> resp = ApiResponse.ok("hello");
        assertEquals(0, resp.code());
        assertEquals("ok", resp.message());
        assertEquals("hello", resp.data());
        assertNotNull(resp.trace_id());
    }

    @Test
    void errorEnvelopeUsesTableCodeAndNoStackTrace() {
        ApiErrorResponse err = ApiErrorResponse.simple(400, "invalid_request_error", "INVALID_ARGUMENT", "参数非法");
        assertEquals(40000, err.code());
        assertEquals("INVALID_ARGUMENT", err.error().code());
        assertNull(err.data());
        assertEquals(40901, ApiErrorResponse.codeOf("USERNAME_EXISTS", 409));
    }

    @Test
    void pageDataUsesNullTotalInsteadOfMinusOne() {
        PageData<String> page = PageData.of(List.of("a"), -1L, 100, "c1", true);
        assertNull(page.total());
        assertEquals("c1", page.cursor());
        assertTrue(page.has_more());
    }

    @Test
    void filterPopulatesContextAndMdc() throws Exception {
        RequestContextFilter filter = new RequestContextFilter();
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("X-Trace-Id", "tr_abc123");
        req.addHeader("X-User-Id", "alice");
        req.addHeader("X-Tenant-Id", "t1");
        req.addHeader("X-Roles", "user,operator");
        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(req, resp, (r, s) -> {
            assertEquals("tr_abc123", RequestContext.traceId());
            assertEquals("alice", RequestContext.userId());
            assertEquals("t1", RequestContext.tenantId());
            assertThrows(ApiException.class, () -> RequestContext.requireTenant("t2"));
            assertDoesNotThrow(() -> RequestContext.requireTenant("t1"));
            assertThrows(ApiException.class, () -> RequestContext.requireRole("admin"));
            assertDoesNotThrow(() -> RequestContext.requireRole("operator"));
        });
        assertEquals("tr_abc123", resp.getHeader("X-Trace-Id"));
        assertNull(RequestContext.userId());
    }
}
