package com.aicoding.auth;

import com.aicoding.platform.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** 认证 HTTP 入口：仅做请求校验/响应包装，业务在 AuthService。 */
@RestController
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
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

    @GetMapping({"/.well-known/openid-configuration", "/oauth2/.well-known/openid-configuration"})
    public ApiResponse<Map<String, Object>> discovery() {
        return ApiResponse.ok(authService.discovery());
    }

    @PostMapping("/api/login")
    public ResponseEntity<ApiResponse<Map<String, Object>>> login(@Valid @RequestBody LoginRequest body) {
        String traceId = org.slf4j.MDC.get("trace_id");
        return ResponseEntity.ok(ApiResponse.ok(authService.login(body.username(), body.password(), traceId)));
    }

    @PostMapping("/api/refresh")
    public ApiResponse<Map<String, Object>> refresh(@Valid @RequestBody RefreshRequest body) {
        return ApiResponse.ok(authService.refresh(body.refresh_token()));
    }

    @PostMapping("/api/logout")
    public ApiResponse<Map<String, Object>> logout(@RequestBody(required = false) LogoutRequest body) {
        String refreshToken = body == null ? null : body.refresh_token();
        String username = body == null ? null : body.username();
        return ApiResponse.ok(authService.logout(refreshToken, username, org.slf4j.MDC.get("trace_id")));
    }

    @PostMapping("/api/register")
    public ResponseEntity<ApiResponse<Map<String, Object>>> register(@Valid @RequestBody RegisterRequest body) {
        Map<String, Object> result = authService.register(
                body.username(), body.password(), body.display_name(), org.slf4j.MDC.get("trace_id"));
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(result));
    }

    @GetMapping("/userinfo")
    public ApiResponse<Map<String, Object>> userinfo(
            @RequestHeader(value = "Authorization", required = false) String auth) {
        return ApiResponse.ok(authService.userinfo(auth));
    }

    @GetMapping("/healthz")
    public ApiResponse<Map<String, String>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok"));
    }
}
