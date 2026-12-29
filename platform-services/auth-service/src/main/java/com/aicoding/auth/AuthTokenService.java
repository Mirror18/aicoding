package com.aicoding.auth;

import com.aicoding.platform.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.server.authorization.settings.AuthorizationServerSettings;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 令牌签发与 refresh token 生命周期（Redis 短期状态唯一下沉处）。 */
@Service
public class AuthTokenService {
    private static final String REFRESH_PREFIX = "aicoding:auth:refresh:";
    private static final long REFRESH_TTL_DEFAULT = 604800L;

    private final JwtEncoder jwtEncoder;
    private final AuthorizationServerSettings settings;
    private final StringRedisTemplate redis;
    private final long refreshTtlSeconds;

    public AuthTokenService(
            JwtEncoder jwtEncoder,
            AuthorizationServerSettings settings,
            StringRedisTemplate redis,
            @Value("${aicoding.auth.refresh-token-ttl-seconds:604800}") long refreshTtlSeconds) {
        this.jwtEncoder = jwtEncoder;
        this.settings = settings;
        this.redis = redis;
        this.refreshTtlSeconds = refreshTtlSeconds > 0 ? refreshTtlSeconds : REFRESH_TTL_DEFAULT;
    }

    public record RefreshSubject(String username, String tenant) {}

    public String issueToken(String username, String tenant, List<String> roles, long ttlSeconds) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(settings.getIssuer())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(ttlSeconds))
                .subject(username)
                .claim("tenant_id", tenant)
                .claim("roles", roles)
                .build();
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }

    public Map<String, Object> issueSession(String username, String tenant, List<String> roles, long ttlSeconds) {
        String access = issueToken(username, tenant, roles, ttlSeconds);
        String refresh = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID();
        try {
            redis.opsForValue().set(
                    REFRESH_PREFIX + sha256(refresh),
                    username + "|" + tenant,
                    Duration.ofSeconds(refreshTtlSeconds));
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthTokenService.class).error(
                    "event=degrade component=auth_refresh reason=redis_unavailable action=hard_fail");
            throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
        }
        return Map.of("access_token", access, "token_type", "Bearer", "expires_in", ttlSeconds,
                "refresh_token", refresh, "username", username, "tenant_id", tenant, "roles", roles);
    }

    public RefreshSubject consumeRefresh(String refreshToken) {
        String stored;
        try {
            stored = redis.opsForValue().getAndDelete(REFRESH_PREFIX + sha256(refreshToken));
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthTokenService.class).error(
                    "event=degrade component=auth_refresh reason=redis_unavailable action=hard_fail");
            throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
        }
        if (stored == null || stored.isBlank()) {
            throw new ApiException(401, "authentication_error", "INVALID_REFRESH_TOKEN", "刷新令牌无效或已过期");
        }
        String[] parts = stored.split("\\|", 2);
        String tenant = parts.length > 1 ? parts[1] : "default";
        return new RefreshSubject(parts[0], tenant);
    }

    public void revokeRefresh(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) return;
        try {
            redis.delete(REFRESH_PREFIX + sha256(refreshToken));
        } catch (Exception e) {
            org.slf4j.LoggerFactory.getLogger(AuthTokenService.class).error(
                    "event=degrade component=auth_logout reason=redis_unavailable action=hard_fail");
            throw new ApiException(503, "service_unavailable", "DEPENDENCY_UNAVAILABLE", "认证存储不可用，请稍后重试");
        }
    }

    private String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
