package com.aicoding.auth;

import com.aicoding.platform.common.ApiErrorResponse;
import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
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

    public record CreateUserRequest(
            @NotBlank @Size(min = 2, max = 64) String username,
            @NotBlank @Size(min = 6, max = 256) String password,
            @Size(max = 128) String display_name,
            @Size(max = 64) String tenant_id,
            List<String> roles
    ) {}

    public record UpdateUserRequest(
            @Size(min = 6, max = 256) String password,
            @Size(max = 128) String display_name,
            Boolean enabled,
            @Size(max = 64) String tenant_id,
            List<String> roles
    ) {}

    /** 从网关注入头或 Bearer JWT 解析调用者；非 admin 返回 403。 */
    private Principal requireAdmin(String auth) {
        if (RequestContext.userId() != null && RequestContext.isAdmin()) {
            return new Principal(RequestContext.userId(), RequestContext.tenantId(), RequestContext.roles());
        }
        if (auth == null || !auth.startsWith("Bearer ")) {
            throw new ApiException(403, "authorization_error", "ADMIN_REQUIRED", "需要 admin 角色");
        }
        Map<String, Object> claims;
        try {
            claims = jwtDecoder.decode(auth.substring(7)).getClaims();
        } catch (Exception e) {
            throw new ApiException(403, "authorization_error", "INVALID_TOKEN", "令牌无效");
        }
        Object rolesRaw = claims.getOrDefault("roles", List.of());
        List<String> roles = rolesRaw instanceof Collection<?> c
                ? c.stream().map(String::valueOf).toList() : new ArrayList<>();
        if (!roles.contains("admin")) {
            throw new ApiException(403, "authorization_error", "ADMIN_REQUIRED", "需要 admin 角色");
        }
        return new Principal(String.valueOf(claims.get("sub")),
                String.valueOf(claims.getOrDefault("tenant_id", "default")), roles);
    }

    /** 用户列表（含角色、启停、租户、创建时间）。 */
    @GetMapping
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @RequestParam(name = "q", required = false) @Size(max = 128) String q,
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit) {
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
        args.add(Math.min(limit, 1000));
        var rows = jdbc.queryForList(sql.toString(), args.toArray());
        return ApiResponse.ok(PageData.of(rows, (long) rows.size(), Math.min(limit, 1000), null, false));
    }

    /** 创建用户：用户名 + 初始密码 + 角色 + 租户。 */
    @PostMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @Valid @RequestBody CreateUserRequest body) {
        Principal caller = requireAdmin(auth);
        String username = body.username().trim();
        String displayName = body.display_name() == null ? "" : body.display_name().trim();
        String tenant = body.tenant_id() == null || body.tenant_id().isBlank() ? "default" : body.tenant_id().trim();
        List<String> roles = rolesOf(body.roles());
        int exists = jdbc.queryForObject("SELECT COUNT(*) FROM auth.users WHERE username = ?", Integer.class, username);
        if (exists > 0) {
            throw new ApiException(409, "conflict", "USERNAME_EXISTS", "用户名已被占用");
        }
        jdbc.update("INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled) VALUES (?, ?, ?, ?, TRUE)",
                username, encoder.encode(body.password()), displayName, tenant);
        for (String role : roles) {
            jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?) ON CONFLICT DO NOTHING", username, role);
        }
        audit(caller, "user.create", "auth/users/" + username, Map.of("roles", roles, "tenant_id", tenant));
        return ResponseEntity.ok(ApiResponse.ok(Map.of("username", username, "roles", roles, "tenant_id", tenant, "enabled", true)));
    }

    /** 修改用户：密码 / 显示名 / 启停 / 租户 / 角色。 */
    @PatchMapping("/{username}")
    public ApiResponse<Map<String, Object>> update(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @PathVariable String username,
            @Valid @RequestBody UpdateUserRequest body) {
        Principal caller = requireAdmin(auth);
        var rows = jdbc.queryForList("SELECT id FROM auth.users WHERE username = ?", username);
        if (rows.isEmpty()) {
            throw new ApiException(404, "not_found", "USER_NOT_FOUND", "用户不存在");
        }
        Map<String, Object> changed = new LinkedHashMap<>();
        if (body.password() != null) {
            jdbc.update("UPDATE auth.users SET password_hash = ? WHERE username = ?", encoder.encode(body.password()), username);
            changed.put("password", "reset");
        }
        if (body.display_name() != null) {
            jdbc.update("UPDATE auth.users SET display_name = ? WHERE username = ?", body.display_name(), username);
            changed.put("display_name", body.display_name());
        }
        if (body.enabled() != null) {
            jdbc.update("UPDATE auth.users SET enabled = ? WHERE username = ?", body.enabled(), username);
            changed.put("enabled", body.enabled());
        }
        if (body.tenant_id() != null) {
            jdbc.update("UPDATE auth.users SET tenant_id = ? WHERE username = ?", body.tenant_id(), username);
            changed.put("tenant_id", body.tenant_id());
        }
        if (body.roles() != null) {
            List<String> roles = rolesOf(body.roles());
            jdbc.update("DELETE FROM auth.roles WHERE username = ?", username);
            for (String role : roles) {
                jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?) ON CONFLICT DO NOTHING", username, role);
            }
            changed.put("roles", roles);
        }
        audit(caller, "user.update", "auth/users/" + username, changed);
        return ApiResponse.ok(Map.of("username", username, "changed", changed));
    }

    /** 删除用户（连同角色），单事务保证一致性。 */
    @DeleteMapping("/{username}")
    public ApiResponse<Map<String, Object>> delete(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @PathVariable String username) {
        Principal caller = requireAdmin(auth);
        if (username.equals(caller.username())) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT", "不能删除当前登录用户");
        }
        int deleted = jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Integer>) conn -> {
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
        if (deleted == 0) {
            throw new ApiException(404, "not_found", "USER_NOT_FOUND", "用户不存在");
        }
        audit(caller, "user.delete", "auth/users/" + username, Map.of());
        return ApiResponse.ok(Map.of("deleted", deleted, "username", username));
    }

    private List<String> rolesOf(Object raw) {
        if (!(raw instanceof Collection<?> c)) return List.of("user");
        List<String> roles = c.stream().map(String::valueOf)
                .filter(r -> List.of("admin", "operator", "user", "service").contains(r)).toList();
        return roles.isEmpty() ? List.of("user") : roles;
    }

    private void audit(Principal actor, String action, String resource, Object detail) {
        try {
            String traceId = org.slf4j.MDC.get("trace_id");
            jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, entity_id, new_value) " +
                            "VALUES (?, ?, 'user', ?, ?, ?, 'success', ?, ?)",
                    traceId, actor.username(), actor.tenant(), action, resource,
                    resource, detail == null ? null : mapper.writeValueAsString(detail));
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(UserAdminController.class).error("审计写入失败: {}", action, e);
        }
    }
}
