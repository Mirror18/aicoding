package com.aicoding.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 用户管理数据访问：auth.users / auth.roles 与审计写入。 */
@Repository
public class UserAdminRepository {
    private final JdbcTemplate jdbc;

    public UserAdminRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> list(String q, int limit) {
        StringBuilder sql = new StringBuilder(
                "SELECT u.username, u.display_name, u.tenant_id, u.enabled, u.created_at, " +
                "COALESCE(json_agg(r.role) FILTER (WHERE r.role IS NOT NULL), '[]') AS roles " +
                "FROM auth.users u LEFT JOIN auth.roles r ON r.username = u.username ");
        List<Object> args = new ArrayList<>();
        if (q != null && !q.isBlank()) {
            sql.append("WHERE u.username ILIKE ? ");
            args.add("%" + q.trim() + "%");
        }
        sql.append("GROUP BY u.id ORDER BY u.created_at DESC LIMIT ?");
        args.add(Math.min(limit, 1000));
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    public boolean exists(String username) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM auth.users WHERE username = ?", Integer.class, username);
        return n != null && n > 0;
    }

    public void insertUser(String username, String passwordHash, String displayName, String tenant) {
        jdbc.update("INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled) "
                        + "VALUES (?, ?, ?, ?, TRUE)",
                username, passwordHash, displayName, tenant);
    }

    public void insertRole(String username, String role) {
        jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?) ON CONFLICT DO NOTHING",
                username, role);
    }

    public void updatePassword(String username, String passwordHash) {
        jdbc.update("UPDATE auth.users SET password_hash = ? WHERE username = ?", passwordHash, username);
    }

    public void updateDisplayName(String username, String displayName) {
        jdbc.update("UPDATE auth.users SET display_name = ? WHERE username = ?", displayName, username);
    }

    public void updateEnabled(String username, boolean enabled) {
        jdbc.update("UPDATE auth.users SET enabled = ? WHERE username = ?", enabled, username);
    }

    public void updateTenant(String username, String tenant) {
        jdbc.update("UPDATE auth.users SET tenant_id = ? WHERE username = ?", tenant, username);
    }

    public void replaceRoles(String username, List<String> roles) {
        jdbc.update("DELETE FROM auth.roles WHERE username = ?", username);
        for (String role : roles) insertRole(username, role);
    }

    public int deleteUser(String username) {
        return jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Integer>) conn -> {
            boolean prevAuto = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try (var ps = conn.prepareStatement("DELETE FROM auth.users WHERE username = ?")) {
                ps.setString(1, username);
                int n = ps.executeUpdate();
                try (var ps2 = conn.prepareStatement("DELETE FROM auth.roles WHERE username = ?")) {
                    ps2.setString(1, username);
                    ps2.executeUpdate();
                }
                conn.commit();
                return n;
            } catch (Exception e) {
                conn.rollback();
                throw e;
            } finally {
                conn.setAutoCommit(prevAuto);
            }
        });
    }

    public void insertAudit(String traceId, String actor, String tenant, String action,
                            String resource, String newValue) {
        jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, entity_id, new_value) "
                        + "VALUES (?, ?, 'user', ?, ?, ?, 'success', ?, ?)",
                traceId, actor, tenant, action, resource, resource, newValue);
    }
}
