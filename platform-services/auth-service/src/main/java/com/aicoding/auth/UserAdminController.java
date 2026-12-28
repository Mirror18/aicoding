package com.aicoding.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.web.bind.annotation.*;

import java.util.*;

/**
 * 用户与角色管理 API（仅 admin 角色可调，经网关 /auth/api/users/**）。
 * 用户/角色存 PG auth.users / auth.roles；所有变更写审计（audit.logs）。
 */
@RestController
@RequestMapping("/api/users")
public class UserAdminController {
    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder encoder;
    private final JwtDecoder jwtDecoder;
    private final ObjectMapper mapper = new ObjectMapper();

    public UserAdminController(JdbcTemplate jdbc, BCryptPasswordEncoder encoder, JwtDecoder jwtDecoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.jwtDecoder = jwtDecoder;
    }

    public record Principal(String username, String tenant, List<String> roles) {}

    /** 从 Bearer JWT 解析调用者；非 admin 返回 403。 */
    private Principal requireAdmin(String auth) {
        if (auth == null || !auth.startsWith("Bearer ")) throw new ForbiddenException("missing token");
        Map<String, Object> claims;
        try {
            claims = jwtDecoder.decode(auth.substring(7)).getClaims();
        } catch (Exception e) {
            throw new ForbiddenException("invalid token");
        }
        Object rolesRaw = claims.getOrDefault("roles", List.of());
        List<String> roles = rolesRaw instanceof Collection<?> c
                ? c.stream().map(String::valueOf).toList() : new ArrayList<>();
        if (!roles.contains("admin")) throw new ForbiddenException("admin role required");
        return new Principal(String.valueOf(claims.get("sub")),
                String.valueOf(claims.getOrDefault("tenant_id", "default")), roles);
    }

    /** 用户列表（含角色、启停、租户、创建时间）。 */
    @GetMapping
    public Map<String, Object> list(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @RequestParam(name = "q", required = false) String q,
                                    @RequestParam(name = "limit", defaultValue = "200") int limit) {
        requireAdmin(auth);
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
        args.add(Math.min(limit, 500));
        var rows = jdbc.queryForList(sql.toString(), args.toArray());
        return Map.of("total", rows.size(), "items", rows);
    }

    /** 创建用户：用户名 + 初始密码 + 角色 + 租户。 */
    @PostMapping
    public ResponseEntity<?> create(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @RequestBody Map<String, Object> body) {
        Principal caller = requireAdmin(auth);
        String username = String.valueOf(body.getOrDefault("username", "")).trim();
        String password = String.valueOf(body.getOrDefault("password", ""));
        String displayName = String.valueOf(body.getOrDefault("display_name", "")).trim();
        String tenant = String.valueOf(body.getOrDefault("tenant_id", "default")).trim();
        List<String> roles = rolesOf(body.get("roles"));
        if (username.isEmpty() || password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("error", "username required, password >= 6 chars"));
        }
        int exists = jdbc.queryForObject("SELECT COUNT(*) FROM auth.users WHERE username = ?", Integer.class, username);
        if (exists > 0) return ResponseEntity.status(409).body(Map.of("error", "username_exists"));
        jdbc.update("INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled) VALUES (?, ?, ?, ?, TRUE)",
                username, encoder.encode(password), displayName, tenant);
        for (String role : roles) {
            jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?) ON CONFLICT DO NOTHING", username, role);
        }
        audit(caller, "user.create", "auth/users/" + username, Map.of("roles", roles, "tenant_id", tenant));
        return ResponseEntity.ok(Map.of("username", username, "roles", roles, "tenant_id", tenant, "enabled", true));
    }

    /** 修改用户：密码 / 显示名 / 启停 / 租户。 */
    @PatchMapping("/{username}")
    public ResponseEntity<?> update(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @PathVariable String username,
                                    @RequestBody Map<String, Object> body) {
        Principal caller = requireAdmin(auth);
        var rows = jdbc.queryForList("SELECT id FROM auth.users WHERE username = ?", username);
        if (rows.isEmpty()) return ResponseEntity.notFound().build();
        Map<String, Object> changed = new LinkedHashMap<>();
        if (body.containsKey("password")) {
            String pwd = String.valueOf(body.get("password"));
            if (pwd.length() < 6) return ResponseEntity.badRequest().body(Map.of("error", "password >= 6 chars"));
            jdbc.update("UPDATE auth.users SET password_hash = ? WHERE username = ?", encoder.encode(pwd), username);
            changed.put("password", "reset");
        }
        if (body.containsKey("display_name")) {
            jdbc.update("UPDATE auth.users SET display_name = ? WHERE username = ?",
                    String.valueOf(body.get("display_name")), username);
            changed.put("display_name", body.get("display_name"));
        }
        if (body.containsKey("enabled")) {
            boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
            jdbc.update("UPDATE auth.users SET enabled = ? WHERE username = ?", enabled, username);
            changed.put("enabled", enabled);
        }
        if (body.containsKey("tenant_id")) {
            jdbc.update("UPDATE auth.users SET tenant_id = ? WHERE username = ?",
                    String.valueOf(body.get("tenant_id")), username);
            changed.put("tenant_id", body.get("tenant_id"));
        }
        if (body.containsKey("roles")) {
            List<String> roles = rolesOf(body.get("roles"));
            jdbc.update("DELETE FROM auth.roles WHERE username = ?", username);
            for (String role : roles) {
                jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?) ON CONFLICT DO NOTHING", username, role);
            }
            changed.put("roles", roles);
        }
        audit(caller, "user.update", "auth/users/" + username, changed);
        return ResponseEntity.ok(Map.of("username", username, "changed", changed));
    }

    /** 删除用户（连同角色）。 */
    @DeleteMapping("/{username}")
    public ResponseEntity<?> delete(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @PathVariable String username) {
        Principal caller = requireAdmin(auth);
        if (username.equals(caller.username())) {
            return ResponseEntity.badRequest().body(Map.of("error", "cannot delete self"));
        }
        int n = jdbc.update("DELETE FROM auth.users WHERE username = ?", username);
        jdbc.update("DELETE FROM auth.roles WHERE username = ?", username);
        if (n == 0) return ResponseEntity.notFound().build();
        audit(caller, "user.delete", "auth/users/" + username, Map.of());
        return ResponseEntity.ok(Map.of("deleted", n, "username", username));
    }

    private List<String> rolesOf(Object raw) {
        if (!(raw instanceof Collection<?> c)) return List.of("user");
        List<String> roles = c.stream().map(String::valueOf).filter(r -> List.of("admin", "operator", "user", "service").contains(r)).toList();
        return roles.isEmpty() ? List.of("user") : roles;
    }

    private void audit(Principal actor, String action, String resource, Object detail) {
        try {
            String traceId = org.slf4j.MDC.get("trace_id");
            jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, detail) " +
                            "VALUES (?, ?, 'user', ?, ?, ?, 'success', ?::jsonb)",
                    traceId, actor.username(), actor.tenant(), action, resource,
                    mapper.writeValueAsString(detail == null ? Map.of() : detail));
        } catch (Exception ignored) { }
    }

    static class ForbiddenException extends RuntimeException {
        ForbiddenException(String msg) { super(msg); }
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<Map<String, String>> forbidden(ForbiddenException e) {
        return ResponseEntity.status(403).body(Map.of("error", e.getMessage()));
    }
}
