package com.aicoding.auth;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 用户与角色管理 API（仅 admin 角色可调，经网关 /auth/api/users/**）。
 * 仅做请求校验/响应包装，业务在 UserAdminService。
 */
@RestController
@RequestMapping("/api/users")
public class UserAdminController {
    private final UserAdminService service;

    public UserAdminController(UserAdminService service) {
        this.service = service;
    }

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

    @GetMapping
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @RequestParam(name = "q", required = false) @Size(max = 128) String q,
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit) {
        service.requireAdmin(auth);
        int effectiveLimit = Math.min(limit, 1000);
        var rows = service.list(q, effectiveLimit);
        return ApiResponse.ok(PageData.of(rows, (long) rows.size(), effectiveLimit, null, false));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @Valid @RequestBody CreateUserRequest body) {
        var caller = service.requireAdmin(auth);
        Map<String, Object> result = service.create(
                caller, body.username(), body.password(), body.display_name(), body.tenant_id(), body.roles());
        return ResponseEntity.ok(ApiResponse.ok(result));
    }

    @PatchMapping("/{username}")
    public ApiResponse<Map<String, Object>> update(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @PathVariable String username,
            @Valid @RequestBody UpdateUserRequest body) {
        var caller = service.requireAdmin(auth);
        Map<String, Object> result = service.update(
                caller, username, body.password(), body.display_name(), body.enabled(), body.tenant_id(), body.roles());
        return ApiResponse.ok(result);
    }

    @DeleteMapping("/{username}")
    public ApiResponse<Map<String, Object>> delete(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @PathVariable String username) {
        var caller = service.requireAdmin(auth);
        return ApiResponse.ok(service.delete(caller, username));
    }
}
