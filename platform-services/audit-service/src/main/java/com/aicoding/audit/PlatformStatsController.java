package com.aicoding.audit;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.RequestContext;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** 平台健康统计（供 admin 运维页展示）。 */
@RestController
@RequestMapping("/api/platform")
public class PlatformStatsController {
    private final PlatformStatsService statsService;

    public PlatformStatsController(PlatformStatsService statsService) {
        this.statsService = statsService;
    }

    @GetMapping("/stats")
    public ApiResponse<Map<String, Object>> stats() {
        RequestContext.requireRole("admin", "operator");
        return ApiResponse.ok(statsService.stats());
    }
}
