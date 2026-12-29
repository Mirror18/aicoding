package com.aicoding.gateway;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.context.config.annotation.RefreshScope;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;

/** 网关 JWT 校验：解析并验证 Bearer token，失败返回 null（由调用方按未认证处理）。 */
@Component
@RefreshScope
public class GatewayTokenVerifier {
    private final SecretKey key;

    public GatewayTokenVerifier(@Value("${aicoding.jwt-secret}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public Claims parseBearer(String bearer) {
        if (bearer == null || !bearer.startsWith("Bearer ")) return null;
        try {
            return Jwts.parser().verifyWith(key).build().parseSignedClaims(bearer.substring(7)).getPayload();
        } catch (Exception ignored) {
            return null;
        }
    }
}
