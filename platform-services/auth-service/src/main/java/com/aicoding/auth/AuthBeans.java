package com.aicoding.auth;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.server.authorization.client.InMemoryRegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClient;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.security.oauth2.server.authorization.settings.ClientSettings;
import org.springframework.security.oauth2.server.authorization.settings.TokenSettings;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.util.UUID;

@Configuration
public class AuthBeans {
    @Bean
    public BCryptPasswordEncoder passwordEncoder(
            @org.springframework.beans.factory.annotation.Value("${aicoding.auth.bcrypt-strength:10}") int strength) {
        int effective = Math.max(4, Math.min(strength, 16));
        return new BCryptPasswordEncoder(effective);
    }

    @Bean
    public UserDetailsService userDetailsService(JdbcTemplate jdbc) { return AuthController.userDetails(jdbc); }

    @Bean
    public RegisteredClientRepository registeredClientRepository(
            @org.springframework.beans.factory.annotation.Value("${aicoding.auth.access-token-ttl-seconds:18000}") long accessTtlSeconds) {
        long accessTtl = accessTtlSeconds > 0 ? accessTtlSeconds : 18000L;
        RegisteredClient web = RegisteredClient.withId(UUID.randomUUID().toString())
                .clientId("admin-web")
                .clientAuthenticationMethod(ClientAuthenticationMethod.NONE) // PKCE public client
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
                .redirectUri("http://127.0.0.1:8080/callback")
                .redirectUri("http://localhost:8080/callback")
                .redirectUri("http://127.0.0.1:8088/callback")
                .scope("openid").scope("profile").scope("roles")
                .clientSettings(ClientSettings.builder().requireProofKey(true).build())
                .tokenSettings(TokenSettings.builder().accessTokenTimeToLive(Duration.ofSeconds(accessTtl)).build())
                .build();
        RegisteredClient gw = RegisteredClient.withId(UUID.randomUUID().toString())
                .clientId("gateway")
                .clientSecret("{noop}admin-web-secret")
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .authorizationGrantType(AuthorizationGrantType.CLIENT_CREDENTIALS)
                .scope("internal")
                .build();
        return new InMemoryRegisteredClientRepository(web, gw);
    }
}
