package com.aicoding.auth;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.RequestContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 用户管理业务：admin 鉴权、用户 CRUD、角色白名单与审计。 */
@Service
public class UserAdminService {
    private static final Logger log = LoggerFactory.getLogger(UserAdminService.class);
    private static final List<String> ALLOWED_ROLES = List.of("admin", "operator", "user", "service");

    private final UserAdminRepository repo;
    private final BCryptPasswordEncoder encoder;
    private final JwtDecoder jwtDecoder;
    private final ObjectMapper mapper = new ObjectMapper();

    public UserAdminService(UserAdminRepository repo, BCryptPasswordEncoder encoder, JwtDecoder jwtDecoder) {
        this.repo = repo;
        this.encoder = encoder;
        this.jwtDecoder = jwtDecoder;
    }

    public record Principal(String username, String tenant, List<String> roles) {}

    public Principal requireAdmin(String authorization) {
        if (RequestContext.userId() != null && RequestContext.isAdmin()) {
            return new Principal(RequestContext.userId(), RequestContext.tenantId(), RequestContext.roles());
        }
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw new ApiException(403, "authorization_error", "ADMIN_REQUIRED", "需要 admin 角色");
        }
        Map<String, Object> claims;
        try {
            claims = jwtDecoder.decode(authorization.substring(7)).getClaims();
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

    public List<Map<String, Object>> list(String q, int limit) {
        return repo.list(q, limit);
    }

    public Map<String, Object> create(Principal caller, String rawUsername, String password,
                                      String rawDisplayName, String rawTenant, Object rawRoles) {
        String username = rawUsername.trim();
        String displayName = rawDisplayName == null ? "" : rawDisplayName.trim();
        String tenant = rawTenant == null || rawTenant.isBlank() ? "default" : rawTenant.trim();
        List<String> roles = rolesOf(rawRoles);
        if (repo.exists(username)) {
            throw new ApiException(409, "conflict", "USERNAME_EXISTS", "用户名已被占用");
        }
        repo.insertUser(username, encoder.encode(password), displayName, tenant);
        for (String role : roles) repo.insertRole(username, role);
        audit(caller, "user.create", "auth/users/" + username,
                Map.of("roles", roles, "tenant_id", tenant));
        return Map.of("username", username, "roles", roles, "tenant_id", tenant, "enabled", true);
    }

    public Map<String, Object> update(Principal caller, String username, String password,
                                      String displayName, Boolean enabled, String tenant, Object rawRoles) {
        if (!repo.exists(username)) {
            throw new ApiException(404, "not_found", "USER_NOT_FOUND", "用户不存在");
        }
        Map<String, Object> changed = new LinkedHashMap<>();
        if (password != null) {
            repo.updatePassword(username, encoder.encode(password));
            changed.put("password", "reset");
        }
        if (displayName != null) {
            repo.updateDisplayName(username, displayName);
            changed.put("display_name", displayName);
        }
        if (enabled != null) {
            repo.updateEnabled(username, enabled);
            changed.put("enabled", enabled);
        }
        if (tenant != null) {
            repo.updateTenant(username, tenant);
            changed.put("tenant_id", tenant);
        }
        if (rawRoles != null) {
            List<String> roles = rolesOf(rawRoles);
            repo.replaceRoles(username, roles);
            changed.put("roles", roles);
        }
        audit(caller, "user.update", "auth/users/" + username, changed);
        return Map.of("username", username, "changed", changed);
    }

    public Map<String, Object> delete(Principal caller, String username) {
        if (username.equals(caller.username())) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT", "不能删除当前登录用户");
        }
        int deleted = repo.deleteUser(username);
        if (deleted == 0) {
            throw new ApiException(404, "not_found", "USER_NOT_FOUND", "用户不存在");
        }
        audit(caller, "user.delete", "auth/users/" + username, Map.of());
        return Map.of("deleted", deleted, "username", username);
    }

    private List<String> rolesOf(Object raw) {
        if (!(raw instanceof Collection<?> c)) return List.of("user");
        List<String> roles = c.stream().map(String::valueOf)
                .filter(ALLOWED_ROLES::contains).toList();
        return roles.isEmpty() ? List.of("user") : roles;
    }

    private void audit(Principal actor, String action, String resource, Object detail) {
        try {
            String serialized = detail == null ? null : mapper.writeValueAsString(detail);
            repo.insertAudit(org.slf4j.MDC.get("trace_id"), actor.username(), actor.tenant(),
                    action, resource, serialized);
        } catch (Exception e) {
            log.error("审计写入失败: {}", action, e);
        }
    }
}
