package com.aicoding.platform.common;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** 统一分页/过滤查询参数。 */
public record PageQuery(
        @Min(value = 1, message = "limit 必须 >= 1")
        @Max(value = 1000, message = "limit 必须 <= 1000")
        Integer limit,
        String cursor
) {
    public int safeLimit() { return limit == null ? 100 : limit; }
    public String safeCursor() { return cursor == null || cursor.isBlank() ? null : cursor.trim(); }
}
