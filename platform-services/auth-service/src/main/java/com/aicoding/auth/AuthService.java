package com.aicoding.auth;

import com.aicoding.platform.common.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/** 认证业务：登录/刷新/登出/注册/用户信息与 OIDC discovery（协调仓储、令牌与审计）。 */
@Service
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final AuthRepository repo;
    private final AuthTokenService tokens;
    private final BCryptPasswordEncoder encoder;
    private final JwtDecoder jwtDecoder;
    private final AuthorizationServerSettings settings;
    private final long accessTtlSeconds;

    public AuthService(
            AuthRepository repo,
            AuthTokenService tokens,
            BCryptPasswordEncoder encoder,
            JwtDecoder jwtDecoder,
            AuthorizationServerSettings settings,
            @Value("${aicoding.auth.access-token-ttl-seconds:18000}") long accessTtlSeconds) {
        this.repo = repo;
        this.tokens = tokens;
        this.encoder = encoder;
        this.jwtDecoder = jwtDecoder;
        this.settings = settings;
        this.accessTtlSeconds = accessTtlSeconds;
    }

    public Map<String, Object> discovery() {
        String issuer = settings.getIssuer();
        return Map.ofEntries(
                Map.entry("issuer", issuer),
                Map.entry("authorization_endpoint", issuer + "/oauth2/authorize"),
                Map.entry("token_endpoint", issuer + "/oauth2/token"),
                Map.entry("jwks_uri", issuer + "/oauth2/jwks"),
                Map.entry("userinfo_endpoint", issuer + "/userinfo"),
                Map.entry("response_types_supported", List.of("code")),
                Map.entry("grant_types_supported", List.of("authorization_code", "refresh_token", "client_credentials")),
                Map.entry("code_challenge_methods_supported", List.of("S256")),
                Map.entry("scopes_supported", List.of("openid", "profile", "roles")),
                Map.entry("subject_types_supported", List.of("public")),
                Map.entry("id_token_signing_alg_values_supported", List.of("RS256"))
        );
    }

    /** 账号密码登录；写登录审计。签发 access_token + refresh_token。 */
    public Map<String, Object> login(String username, String password, String traceId) {
        AuthRepository.UserAuth auth = repo.findUserAuth(username);
        boolean ok = auth != null && auth.enabled() && encoder.matches(password, auth.passwordHash());
        insertAudit(traceId, username, ok ? "success" : "failure", "login", "auth");
        if (!ok) {
            throw new ApiException(401, "authentication_error", "INVALID_CREDENTIALS", "用户名或密码错误");
        }
        List<String> roles = repo.rolesOf(username);
        return tokens.issueSession(username, auth.tenantId(), roles, accessTtlSeconds);
    }

    /** 刷新令牌：Redis GETDEL 原子消费旧 refresh（防并发重复刷新）。 */
    public Map<String, Object> refresh(String refreshToken) {
        AuthTokenService.RefreshSubject subject = tokens.consumeRefresh(refreshToken);
        AuthRepository.EnabledUser user = repo.findEnabledUser(subject.username());
        if (user == null || !user.enabled()) {
            throw new ApiException(401, "authentication_error", "INVALID_REFRESH_TOKEN", "刷新令牌无效或已过期");
        }
        List<String> roles = repo.rolesOf(subject.username());
        return tokens.issueSession(subject.username(), subject.tenant(), roles, accessTtlSeconds);
    }

    /** 登出：吊销该 refresh token 并写审计。 */
    public Map<String, Object> logout(String refreshToken, String username, String traceId) {
        tokens.revokeRefresh(refreshToken);
        String actor = username == null ? "unknown" : username;
        insertAudit(traceId, actor, "success", "logout", "auth");
        return Map.of("logged_out", true);
    }

    /** 自助注册：首个用户自动成为 admin，后续为 user；写审计。 */
    public Map<String, Object> register(String rawUsername, String password, String rawDisplayName, String traceId) {
        String username = rawUsername.trim();
        if (!username.matches("^[a-zA-Z0-9_.-]{2,64}$")) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT",
                    "用户名需 2-64 位字母数字或 _.-");
        }
        if (repo.countByUsername(username) > 0) {
            throw new ApiException(409, "conflict", "USERNAME_EXISTS", "用户名已被占用");
        }
        boolean firstUser = repo.countUsers() == 0;
        String role = firstUser ? "admin" : "user";
        String displayName = rawDisplayName == null ? "" : rawDisplayName.trim();
        repo.insertUser(username, encoder.encode(password), displayName);
        repo.insertRole(username, role);
        insertAudit(traceId, username, "success", "user.register", "auth/users/" + username);
        return Map.of(
                "username", username, "role", role, "first_user", firstUser,
                "message", firstUser ? "注册成功，首个用户已授予 admin 角色" : "注册成功，默认 user 角色");
    }

    public Map<String, Object> userinfo(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw new ApiException(401, "authentication_error", "UNAUTHENTICATED", "未认证");
        }
        try {
            var claims = jwtDecoder.decode(authorization.substring(7)).getClaims();
            return Map.of(
                    "sub", claims.get("sub"),
                    "tenant_id", claims.getOrDefault("tenant_id", "default"),
                    "roles", claims.getOrDefault("roles", List.of()));
        } catch (Exception e) {
            throw new ApiException(401, "authentication_error", "INVALID_TOKEN", "令牌无效");
        }
    }

    private void insertAudit(String traceId, String actor, String result, String action, String resource) {
        try {
            repo.insertAudit(traceId, actor, "user", "default", action, resource, result, resource, null, null);
        } catch (Exception e) {
            log.error("审计写入失败: {}", action, e);
        }
    }
}
