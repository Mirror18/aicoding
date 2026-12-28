package com.aicoding.platform.common;

import java.util.List;

/** 统一分页数据结构，置于 ApiResponse.data。 */
public record PageData<T>(List<T> items, Long total, int limit, String cursor, boolean has_more) {
    /** 游标翻页且总数未知时 total 显式为 null，禁止 -1 哨兵。 */
    public static <T> PageData<T> of(List<T> items, Long total, int limit, String cursor, boolean hasMore) {
        return new PageData<>(items, total == null || total < 0 ? null : total, limit, cursor, hasMore);
    }
}
