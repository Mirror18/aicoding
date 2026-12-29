package com.aicoding.storage;

import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

/** 对象存储 HTTP 入口：参数校验 + 响应包装，业务在 StorageService。 */
@RestController
@RequestMapping("/api/storage")
public class StorageController {
    private final StorageService storageService;

    public StorageController(StorageService storageService) {
        this.storageService = storageService;
    }

    @PostMapping("/objects")
    public ApiResponse<Map<String, Object>> upload(@RequestParam("file") MultipartFile file,
                                                   @RequestParam(name = "tenant", defaultValue = "default") String tenant,
                                                   @RequestParam(name = "path", defaultValue = "") String path) throws Exception {
        return ApiResponse.ok(storageService.upload(file, tenant, path));
    }

    @GetMapping("/objects")
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestParam(name = "tenant", defaultValue = "default") String tenant,
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit) {
        int effectiveLimit = Math.min(limit, 1000);
        var rows = storageService.list(limit);
        return ApiResponse.ok(PageData.of(rows, (long) rows.size(), effectiveLimit, null, false));
    }

    @GetMapping("/objects/**")
    public ResponseEntity<?> download(HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        var meta = storageService.downloadMeta(key);
        byte[] data = storageService.downloadBytes(key);
        String contentType = (String) meta.get("content_type");
        return ResponseEntity.ok()
                .header("Content-Type", contentType == null ? "application/octet-stream" : contentType)
                .body(data);
    }

    @DeleteMapping("/objects/**")
    public ApiResponse<Map<String, Object>> delete(HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        return ApiResponse.ok(storageService.delete(key));
    }

    @GetMapping("/presign")
    public ApiResponse<Map<String, Object>> presign(@RequestParam(name = "key") @NotBlank String key,
                                                     @RequestParam(name = "method", defaultValue = "GET") String method,
                                                     @RequestParam(name = "expires_seconds", defaultValue = "900")
                                                     @Min(60) @Max(86400) int expiresSeconds) {
        return ApiResponse.ok(storageService.presign(key, method, expiresSeconds));
    }

    @GetMapping("/healthz")
    public ApiResponse<Map<String, String>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok", "backend", "seaweedfs"));
    }
}
