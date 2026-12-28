package com.aicoding.auth;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.core.oidc.OidcScopes;
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization;
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/** 自研用户中心：OIDC 授权码 + PKCE 登录、JWKS/JWT 签发、用户角色与审计。 */
@RestController
public class AuthController {
    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final JwtEncoder jwtEncoder;
    private final AuthorizationServerSettings settings;
    private final RegisteredClientRepository clientRepo;
    private final JwtDecoder jwtDecoder;

    public AuthController(JdbcTemplate jdbc, JwtEncoder jwtEncoder, JwtDecoder jwtDecoder,
                          AuthorizationServerSettings settings,
                          RegisteredClientRepository clientRepo) {
        this.jdbc = jdbc;
        this.jwtEncoder = jwtEncoder;
        this.jwtDecoder = jwtDecoder;
        this.settings = settings;
        this.clientRepo = clientRepo;
    }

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

    /** 账号密码登录（供 admin SPA 登录页 / OIDC 授权码流程）；写登录审计。 */
    @PostMapping("/api/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body) {
        String username = body.getOrDefault("username", "");
        String password = body.getOrDefault("password", "");
        var rows = jdbc.queryForList("SELECT password_hash, enabled, tenant_id FROM auth.users WHERE username = ?", username);
        boolean ok = !rows.isEmpty() && Boolean.TRUE.equals(rows.get(0).get("enabled"))
                && encoder.matches(password, (String) rows.get(0).get("password_hash"));
        String traceId = org.slf4j.MDC.get("trace_id");
        insertAudit(traceId, username, "user", ok ? "success" : "failure", "login", "auth",
                Map.of("username", username, "result", ok ? "success" : "failure"));
        if (!ok) return ResponseEntity.status(401).body(Map.of("error", "invalid_credentials"));
        String tenant = (String) rows.get(0).get("tenant_id");
        List<String> roles = jdbc.query("SELECT role FROM auth.roles WHERE username = ?",
                (rs, i) -> rs.getString("role"), username);
        String token = issueToken(username, tenant, roles, 3600);
        return ResponseEntity.ok(Map.of("access_token", token, "token_type", "Bearer",
                "expires_in", 3600, "username", username, "tenant_id", tenant, "roles", roles));
    }

    @GetMapping("/userinfo")
    public ResponseEntity<?> userinfo(@RequestHeader(value = "Authorization", required = false) String auth) {
        if (auth == null || !auth.startsWith("Bearer ")) return ResponseEntity.status(401).build();
        try {
            var claims = jwtDecoder.decode(auth.substring(7)).getClaims();
            return ResponseEntity.ok(Map.of("sub", claims.get("sub"), "tenant_id",
                    claims.getOrDefault("tenant_id", "default"), "roles", claims.getOrDefault("roles", List.of())));
        } catch (Exception e) {
            return ResponseEntity.status(401).body(Map.of("error", "invalid_token"));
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
            jdbc.update("INSERT INTO audit.logs(trace_id, actor_id, actor_type, tenant_id, action, resource, result, detail) " +
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb)",
                    traceId, actor, type, "default", action, resource, result,
                    detail instanceof Map ? new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(detail) : "{}");
        } catch (Exception ignored) { }
    }

    @GetMapping("/healthz")
    public Map<String, String> healthz() { return Map.of("status", "ok"); }
}
