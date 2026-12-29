package com.aicoding.storage;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

/** storage.objects 元数据访问（文件本体在 SeaweedFS）。 */
@Repository
public class StorageObjectRepository {
    private final JdbcTemplate jdbc;

    public StorageObjectRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void upsert(String bucket, String key, String tenantId, String contentType, long sizeBytes, String url) {
        jdbc.update("INSERT INTO storage.objects(bucket, object_key, tenant_id, content_type, size_bytes, s3_url) "
                        + "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (bucket, object_key) DO UPDATE SET "
                        + "size_bytes=EXCLUDED.size_bytes, s3_url=EXCLUDED.s3_url",
                bucket, key, tenantId, contentType, sizeBytes, url);
    }

    public List<Map<String, Object>> listActive(String tenantId, int limit) {
        return jdbc.queryForList("SELECT bucket, object_key, tenant_id, content_type, size_bytes, s3_url, created_at "
                        + "FROM storage.objects WHERE tenant_id = ? AND status = 'ACTIVE' "
                        + "ORDER BY created_at DESC LIMIT ?",
                tenantId, limit);
    }

    public Map<String, Object> findActive(String bucket, String key) {
        var rows = jdbc.queryForList(
                "SELECT content_type, s3_url, tenant_id FROM storage.objects "
                        + "WHERE bucket=? AND object_key=? AND status='ACTIVE'", bucket, key);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public String findTenant(String bucket, String key) {
        var rows = jdbc.queryForList(
                "SELECT tenant_id FROM storage.objects WHERE bucket=? AND object_key=? AND status='ACTIVE'",
                bucket, key);
        return rows.isEmpty() ? null : (String) rows.get(0).get("tenant_id");
    }

    public int markDeleted(String bucket, String key) {
        return jdbc.update("UPDATE storage.objects SET status='DELETED' WHERE bucket=? AND object_key=?", bucket, key);
    }
}
