package com.aicoding.auth;

import com.aicoding.platform.common.ApiErrorResponse;
import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

/** 自研用户中心：OIDC 授权码 + PKCE 登录、JWKS/JWT 签发、用户角色与审计。 */
@RestController
public class AuthController {
    /** refresh token 在 Redis 的命名空间（短期状态唯一下沉处，不做 PG 兜底）。 */
    private static final String REFRESH_PREFIX = "aicoding:auth:refresh:";

    @org.springframework.beans.factory.annotation.Value("${aicoding.auth.access-token-ttl-seconds:18000}")
    private long accessTtlSeconds;
    @org.springframework.beans.factory.annotation.Value("${aicoding.auth.refresh-token-ttl-seconds:604800}")
    private long refreshTtlSeconds;

    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder encoder;
    private final JwtEncoder jwtEncoder;
    private final AuthorizationServerSettings settings;
    private final JwtDecoder jwtDecoder;
    private final StringRedisTemplate redis;

    public AuthController(JdbcTemplate jdbc, JwtEncoder jwtEncoder, JwtDecoder jwtDecoder,
                          AuthorizationServerSettings settings,
                          org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository clientRepo,
                          StringRedisTemplate redis,
                          BCryptPasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.jwtEncoder = jwtEncoder;
        this.jwtDecoder = jwtDecoder;
        this.settings = settings;
        this.redis = redis;
    }

    public record LoginRequest(
            @NotBlank(message = "用户名不能为空") @Size(max = 64) String username,
            @NotBlank(message = "密码不能为空") @Size(max = 256) String password
    ) {}

    public record RefreshRequest(@NotBlank(message = "refresh_token 不能为空") String refresh_token) {}

    public record LogoutRequest(String refresh_token, String username) {}

    public record RegisterRequest(
            @NotBlank(message = "用户名不能为空") @Size(min = 2, max = 64) String username,
            @NotBlank(message = "密码不能为空") @Size(min = 6, max = 256) String password,
            @Size(max = 128) String display_name
    ) {}

    public static UserDetailsService userDetails(JdbcTemplate jdbc) {
        return username -> {
            var rows = jdbc.queryForList("SELECT password_hash, enabled FROM auth.users WHERE username = ?", username);
            if (rows.isEmpty()) throw new org.springframework.security.core.userdetails.UsernameNotFoundException(username);
            var row = rows.get(0);
            List<SimpleGrantedAuthority> roles = jdbc.queryForList(
                    "SELECT role FROM auth.roles WHERE username = ?", username, String.class)
                    .stream().map(r -> new SimpleGrantedAuthority("ROLE_" + r)).toList();
            return new User(username, (String) row.get("password_hash"),
                    Boolean.TRUE.equals(row.get("enabled")), true, true, true, roles);
        };
    }

    @GetMapping({"/.well-known/openid-configuration", "/oauth2/.well-known/openid-configuration"})
    public ApiResponse<Map<String, Object>> discovery() {
        String issuer = settings.getIssuer();
        return ApiResponse.ok(Map.ofEntries(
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
        ));
    }

    /** 账号密码登录；写登录审计。签发 access_token + refresh_token。 */
    @PostMapping("/api/login")
    public ResponseEntity<ApiResponse<Map<String, Object>>> login(@Valid @RequestBody LoginRequest body) {
        var rows = jdbc.queryForList("SELECT password_hash, enabled, tenant_id FROM auth.users WHERE username = ?", body.username());
        boolean ok = !rows.isEmpty() && Boolean.TRUE.equals(rows.get(0).get("enabled"))
                && encoder.matches(body.password(), (String) rows.get(0).get("password_hash"));
        String traceId = org.slf4j.MDC.get("trace_id");
        insertAudit(traceId, body.username(), "user", ok ? "success" : "failure", "login", "auth",
                Map.of("username", body.username(), "result", ok ? "success" : "failure"));
        if (!ok) {
            throw new ApiException(401, "authentication_error", "INVALID_CREDENTIALS", "用户名或密码错误");
        }
        String tenant = (String) rows.get(0).get("tenant_id");
        List<String> roles = jdbc.query("SELECT role FROM auth.roles WHERE username = ?",
                (rs, i) -> rs.getString("role"), body.username());
        return ResponseEntity.ok(ApiResponse.ok(tokenPayload(body.username(), tenant, roles, accessTtlSeconds)));
    }

    /** 刷新令牌：Redis GETDEL 原子消费旧 refresh（防并发重复刷新），Redis 不可用直接 503。 */
    @PostMapping("/api/refresh")
    public ApiResponse<Map<String, Object>> refresh(@Valid @RequestBody RefreshRequest body) {
        String key = REFRESH_PREFIX + sha256(body.refresh_token());
        String stored;
        try {
            stored = redis.opsForValue().getAndDelete(key);
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthController.class).error(
                    "event=degrade component=auth_refresh reason=redis_unavailable action=hard_fail");
            throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
        }
        if (stored == null || stored.isBlank()) {
            throw new ApiException(401, "authentication_error", "INVALID_REFRESH_TOKEN", "刷新令牌无效或已过期");
        }
        String[] parts = stored.split("\\|", 2);
        String username = parts[0];
        String tenant = parts.length > 1 ? parts[1] : "default";
        var rows = jdbc.queryForList(
                "SELECT enabled, tenant_id FROM auth.users WHERE username = ?", username);
        if (rows.isEmpty() || !Boolean.TRUE.equals(rows.get(0).get("enabled"))) {
            throw new ApiException(401, "authentication_error", "INVALID_REFRESH_TOKEN", "刷新令牌无效或已过期");
        }
        List<String> roles = jdbc.query("SELECT role FROM auth.roles WHERE username = ?",
                (rs, i) -> rs.getString("role"), username);
        return ApiResponse.ok(tokenPayload(username, tenant, roles, accessTtlSeconds));
    }

    /** 登出：吊销该 refresh token。 */
    @PostMapping("/api/logout")
    public ApiResponse<Map<String, Object>> logout(@RequestBody(required = false) LogoutRequest body) {
        String refreshToken = body == null ? null : body.refresh_token();
        if (refreshToken != null && !refreshToken.isBlank()) {
            try {
                redis.delete(REFRESH_PREFIX + sha256(refreshToken));
            } catch (Exception e) {
                org.slf4j.LoggerFactory.getLogger(AuthController.class).error(
                        "event=degrade component=auth_logout reason=redis_unavailable action=hard_fail");
                throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
            }
        }
        String actor = body == null || body.username() == null ? "unknown" : body.username();
        insertAudit(org.slf4j.MDC.get("trace_id"), actor, "user", "success", "logout", "auth", Map.of());
        return ApiResponse.ok(Map.of("logged_out", true));
    }

    private Map<String, Object> tokenPayload(String username, String tenant, List<String> roles, long ttlSeconds) {
        String access = issueToken(username, tenant, roles, ttlSeconds);
        String refresh = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID();
        try {
            redis.opsForValue().set(
                    REFRESH_PREFIX + sha256(refresh),
                    username + "|" + tenant,
                    java.time.Duration.ofSeconds(refreshTtlSeconds > 0 ? refreshTtlSeconds : 604800));
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthController.class).error(
                    "event=degrade component=auth_refresh reason=redis_unavailable action=hard_fail");
            throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
        }
        return Map.of("access_token", access, "token_type", "Bearer", "expires_in", ttlSeconds,
                "refresh_token", refresh, "username", username, "tenant_id", tenant, "roles", roles);
    }

    private String sha256(String value) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** 自助注册：首个用户自动成为 admin，后续为 user；用户名唯一、密码 >= 6 位；写审计。 */
    @PostMapping("/api/register")
    public ResponseEntity<ApiResponse<Map<String, Object>>> register(@Valid @RequestBody RegisterRequest body) {
        String username = body.username().trim();
        if (!username.matches("^[a-zA-Z0-9_.-]{2,64}$")) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ARGUMENT",
                    "用户名需 2-64 位字母数字或 _.-");
        }
        int exists = jdbc.queryForObject("SELECT COUNT(*) FROM auth.users WHERE username = ?", Integer.class, username);
        if (exists > 0) {
            throw new ApiException(409, "conflict", "USERNAME_EXISTS", "用户名已被占用");
        }
        boolean firstUser = Objects.requireNonNullElse(
                jdbc.queryForObject("SELECT COUNT(*) FROM auth.users", Integer.class), 0) == 0;
        String role = firstUser ? "admin" : "user";
        String displayName = body.display_name() == null ? "" : body.display_name().trim();
        jdbc.update("INSERT INTO auth.users(username, password_hash, display_name, tenant_id, enabled) VALUES (?, ?, ?, 'default', TRUE)",
                username, encoder.encode(body.password()), displayName);
        jdbc.update("INSERT INTO auth.roles(username, role) VALUES (?, ?)", username, role);
        insertAudit(org.slf4j.MDC.get("trace_id"), username, "user", "success", "user.register", "auth/users/" + username,
                Map.of("role", role, "first_user", firstUser));
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(Map.of(
                "username", username, "role", role, "first_user", firstUser,
                "message", firstUser ? "注册成功，首个用户已授予 admin 角色" : "注册成功，默认 user 角色")));
    }

    @GetMapping("/userinfo")
    public ApiResponse<Map<String, Object>> userinfo(@RequestHeader(value = "Authorization", required = false) String auth) {
        if (auth == null || !auth.startsWith("Bearer ")) {
            throw new ApiException(401, "authentication_error", "UNAUTHENTICATED", "未认证");
        }
        try {
            var claims = jwtDecoder.decode(auth.substring(7)).getClaims();
            return ApiResponse.ok(Map.of("sub", claims.get("sub"), "tenant_id",
                    claims.getOrDefault("tenant_id", "default"), "roles", claims.getOrDefault("roles", List.of())));
        } catch (Exception e) {
            throw new ApiException(401, "authentication_error", "INVALID_TOKEN", "令牌无效");
        }
    }

    private String issueToken(String username, String tenant, List<String> roles, long ttlSeconds) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(settings.getIssuer())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(ttlSeconds))
                .subject(username)
                .claim("tenant_id", tenant)
                .claim("roles", roles)
                .build();
        return jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(
                JwsHeader.with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    private void insertAudit(String traceId, String actor, String type, String result, String action, String resource, Object detail) {
        try {
            String oldValue = null;
            String newValue = null;
            if (detail instanceof Map<?, ?> map) {
                Object o = map.get("old_value");
                Object n = map.get("new_value");
                oldValue = o == null ? null : String.valueOf(o);
                newValue = n == null ? null : String.valueOf(n);
            }
            jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, entity_id, old_value, new_value) " +
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    traceId, actor, type, "default", action, resource, result, resource, oldValue, newValue);
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthController.class).error("审计写入失败: {}", action, e);
        }
    }

    @GetMapping("/healthz")
    public ApiResponse<Map<String, String>> healthz() { return ApiResponse.ok(Map.of("status", "ok")); }
}
