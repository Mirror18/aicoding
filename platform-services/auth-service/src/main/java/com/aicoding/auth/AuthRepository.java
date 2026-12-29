package com.aicoding.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

/** auth schema 数据访问：用户/角色查询与写入、登录/注册审计写入。 */
@Repository
public class AuthRepository {
    private final JdbcTemplate jdbc;

    public AuthRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record UserAuth(String passwordHash, boolean enabled, String tenantId) {}

    public UserAuth findUserAuth(String username) {
        var rows = jdbc.queryForList(
                "SELECT password_hash, enabled, tenant_id FROM auth.users WHERE username = ?", username);
        if (rows.isEmpty()) return null;
        var row = rows.get(0);
        return new UserAuth(
                (String) row.get("password_hash"),
                Boolean.TRUE.equals(row.get("enabled")),
                (String) row.get("tenant_id"));
    }

    public record EnabledUser(boolean enabled, String tenantId) {}

    public EnabledUser findEnabledUser(String username) {
        var rows = jdbc.queryForList(
                "SELECT enabled, tenant_id FROM auth.users WHERE username = ?", username);
        if (rows.isEmpty()) return null;
        var row = rows.get(0);
        return new EnabledUser(Boolean.TRUE.equals(row.get("enabled")), (String) row.get("tenant_id"));
    }

    public List<String> rolesOf(String username) {
        return jdbc.query("SELECT role FROM auth.roles WHERE username = ?",
                (rs, i) -> rs.getString("role"), username);
    }

    public int countByUsername(String username) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM auth.users WHERE username = ?", Integer.class, username);
        return n == null ? 0 : n;
    }

    public int countUsers() {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM auth.users", Integer.class);
        return n == null ? 0 : n;
    }

    public void insertUser(String username, String passwordHash, String displayName) {
        jdbc.update("INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled) "
                        + "VALUES (?, ?, ?, 'default', TRUE)",
                username, passwordHash, displayName);
    }

    public void insertRole(String username, String role) {
        jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?)", username, role);
    }

    public UserDetails loadUserDetails(String username) {
        UserAuth auth = findUserAuth(username);
        if (auth == null) throw new UsernameNotFoundException(username);
        List<SimpleGrantedAuthority> authorities = rolesOf(username).stream()
                .map(r -> new SimpleGrantedAuthority("ROLE_" + r)).toList();
        return new User(username, auth.passwordHash(), auth.enabled(), true, true, true, authorities);
    }

    public void insertAudit(String traceId, String actor, String actorType, String tenantId,
                            String action, String resource, String result,
                            String entityId, String oldValue, String newValue) {
        jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, entity_id, old_value, new_value) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                traceId, actor, actorType, tenantId, action, resource, result, entityId, oldValue, newValue);
    }
}
