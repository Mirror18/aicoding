package com.aicoding.storage;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.ApiResponse;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import jakarta.annotation.PostConstruct;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.net.URI;
import java.time.Duration;
import java.util.*;

/** 对象存储：文件本体存 SeaweedFS(S3)，PG storage.objects 只存元数据与对象地址。 */
@RestController
@RequestMapping("/api/storage")
public class StorageController {
    private static final long MAX_UPLOAD_BYTES = 100L * 1024 * 1024;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "application/octet-stream", "text/plain", "text/markdown", "text/csv", "application/json",
            "application/pdf", "application/zip", "image/png", "image/jpeg", "image/gif", "image/webp");
    private final JdbcTemplate jdbc;
    @Value("${aicoding.storage.s3-endpoint}") private String endpoint;
    @Value("${aicoding.storage.bucket}") private String bucket;
    @Value("${aicoding.storage.access-key}") private String accessKey;
    @Value("${aicoding.storage.secret-key}") private String secretKey;
    /** 客户端/浏览器可达的对外端点（presign 与 s3_url 使用；SDK 仍走内部 endpoint） */
    @Value("${aicoding.storage.public-endpoint:${AICODING_S3_PUBLIC_ENDPOINT:http://127.0.0.1:8333}}") private String publicEndpoint;
    private S3Client s3;
    private S3Presigner presigner;

    public StorageController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @PostConstruct
    public void init() {
        try {
            if (publicEndpoint == null || publicEndpoint.isBlank()) publicEndpoint = endpoint;
            var creds = StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey));
            s3 = S3Client.builder()
                    .endpointOverride(URI.create(endpoint))
                    .region(Region.US_EAST_1)
                    .credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                    .build();
            // 预签名 URL 必须由对外可达端点签发（Host 参与 SigV4 签名）；presigner 不发起网络连接
            presigner = S3Presigner.builder().endpointOverride(URI.create(publicEndpoint))
                    .region(Region.US_EAST_1).credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build()).build();
            if (!s3.listBuckets().buckets().stream().anyMatch(b -> b.name().equals(bucket))) {
                s3.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
            }
        } catch (Exception e) {
            // 显式失败：对象存储不可用时不再静默降级本地目录
            throw new IllegalStateException("SeaweedFS S3 初始化失败（endpoint=" + endpoint + ", bucket=" + bucket + "）: " + e.getMessage(), e);
        }
    }

    @PostMapping("/objects")
    public ApiResponse<Map<String, Object>> upload(@RequestParam("file") MultipartFile file,
                                                   @RequestParam(name = "tenant", defaultValue = "default") String tenant,
                                                   @RequestParam(name = "path", defaultValue = "") String path) throws Exception {
        // 租户以网关注入头为准，禁止客户端伪造（OWASP API1/API3）
        String effectiveTenant = RequestContext.tenantId();
        if (file.isEmpty() || file.getSize() > MAX_UPLOAD_BYTES) {
            throw new ApiException(413, "invalid_request_error", "PAYLOAD_TOO_LARGE", "文件大小须在 1B–100MB 之间");
        }
        String contentType = file.getContentType() == null ? "application/octet-stream" : file.getContentType().split(";")[0].trim();
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new ApiException(415, "invalid_request_error", "UNSUPPORTED_MEDIA_TYPE", "不支持的文件类型: " + contentType);
        }
        String safePath = validatePath(path);
        String key = (safePath.isEmpty() ? "" : safePath + "/")
                + UUID.randomUUID().toString().replace("-", "") + "-" + cleanName(file.getOriginalFilename());
        byte[] data = file.getBytes();
        String url = putObject(key, data, contentType);
        jdbc.update("INSERT INTO storage.objects(bucket, object_key, tenant_id, content_type, size_bytes, s3_url) " +
                        "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (bucket, object_key) DO UPDATE SET size_bytes=EXCLUDED.size_bytes, s3_url=EXCLUDED.s3_url",
                bucket, key, effectiveTenant, contentType, (long) data.length, url);
        return ApiResponse.ok(Map.of("bucket", bucket, "key", key, "tenant_id", effectiveTenant,
                "size_bytes", data.length, "url", url, "content_type", contentType));
    }

    @GetMapping("/objects")
    public ApiResponse<PageData<Map<String, Object>>> list(
            @RequestParam(name = "tenant", defaultValue = "default") String tenant,
            @RequestParam(name = "limit", defaultValue = "100") @Min(1) @Max(1000) int limit) {
        String effectiveTenant = RequestContext.tenantId();
        int effectiveLimit = Math.min(limit, 1000);
        var rows = jdbc.queryForList("SELECT bucket, object_key, tenant_id, content_type, size_bytes, s3_url, created_at " +
                "FROM storage.objects WHERE tenant_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT ?",
                effectiveTenant, effectiveLimit);
        return ApiResponse.ok(PageData.of(rows, (long) rows.size(), effectiveLimit, null, false));
    }

    @GetMapping("/objects/**")
    public ResponseEntity<?> download(jakarta.servlet.http.HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        var rows = jdbc.queryForList(
                "SELECT content_type, s3_url, tenant_id FROM storage.objects WHERE bucket=? AND object_key=? AND status='ACTIVE'",
                bucket, key);
        if (rows.isEmpty()) throw ApiException.notFound("存储对象不存在");
        // 对象级租户授权（OWASP API1 BOLA）
        RequestContext.requireTenant((String) rows.get(0).get("tenant_id"));
        String contentType = (String) rows.get(0).get("content_type");
        byte[] data = getObject(key);
        if (data == null) throw ApiException.notFound("存储对象不存在");
        return ResponseEntity.ok()
                .header("Content-Type", contentType == null ? "application/octet-stream" : contentType)
                .body(data);
    }

    @DeleteMapping("/objects/**")
    public ApiResponse<Map<String, Object>> delete(jakarta.servlet.http.HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        var rows = jdbc.queryForList("SELECT tenant_id FROM storage.objects WHERE bucket=? AND object_key=? AND status='ACTIVE'",
                bucket, key);
        if (rows.isEmpty()) throw ApiException.notFound("存储对象不存在");
        RequestContext.requireTenant((String) rows.get(0).get("tenant_id"));
        try {
            s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
        } catch (Exception e) {
            throw new ApiException(502, "upstream_error", "UPSTREAM_UNAVAILABLE", "对象存储删除失败: " + e.getMessage());
        }
        int n = jdbc.update("UPDATE storage.objects SET status='DELETED' WHERE bucket=? AND object_key=?", bucket, key);
        return ApiResponse.ok(Map.of("deleted", n, "key", key));
    }

    @GetMapping("/presign")
    public ApiResponse<Map<String, Object>> presign(@RequestParam(name = "key") @NotBlank String key,
                                                     @RequestParam(name = "method", defaultValue = "GET") String method,
                                                     @RequestParam(name = "expires_seconds", defaultValue = "900")
                                                     @Min(60) @Max(86400) int expiresSeconds) {
        RequestContext.requireRole("admin", "operator", "service");
        var rows = jdbc.queryForList("SELECT tenant_id FROM storage.objects WHERE bucket=? AND object_key=? AND status='ACTIVE'",
                bucket, key);
        if (!rows.isEmpty()) RequestContext.requireTenant((String) rows.get(0).get("tenant_id"));
        if (!method.equalsIgnoreCase("GET") && !method.equalsIgnoreCase("PUT")) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ENUM", "method 仅支持 GET 或 PUT");
        }
        Duration ttl = Duration.ofSeconds(expiresSeconds);
        String url = method.equalsIgnoreCase("PUT")
                ? presigner.presignPutObject(PutObjectPresignRequest.builder()
                        .signatureDuration(ttl).putObjectRequest(PutObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString()
                : presigner.presignGetObject(GetObjectPresignRequest.builder()
                        .signatureDuration(ttl).getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString();
        return ApiResponse.ok(Map.of("url", url, "method", method, "expires_in", expiresSeconds));
    }

    private String validatePath(String path) {
        if (path == null || path.isBlank()) return "";
        String normalized = path.replace('\\', '/').replaceAll("^/+|/+$", "");
        for (String seg : normalized.split("/")) {
            if (seg.isEmpty() || seg.equals(".") || seg.equals("..") || !seg.matches("[A-Za-z0-9._-]+")) {
                throw new ApiException(400, "invalid_request_error", "INVALID_FILE_PATH", "path 包含非法路径段");
            }
        }
        return normalized;
    }

    private String putObject(String key, byte[] data, String contentType) {
        try {
            s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key)
                    .contentType(contentType).build(), RequestBody.fromBytes(data));
        } catch (Exception e) {
            throw new ApiException(502, "upstream_error", "UPSTREAM_UNAVAILABLE", "对象存储写入失败: " + e.getMessage());
        }
        String base = publicEndpoint == null ? "" : publicEndpoint.replaceAll("/+$", "");
        return base + "/" + bucket + "/" + key;
    }

    private byte[] getObject(String key) {
        try { validatePath(key); } catch (ApiException e) { return null; }
        try {
            return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build()).asByteArray();
        } catch (software.amazon.awssdk.services.s3.model.NoSuchKeyException e) {
            return null;
        } catch (Exception e) {
            throw new ApiException(502, "upstream_error", "UPSTREAM_UNAVAILABLE", "对象存储读取失败: " + e.getMessage());
        }
    }

    private String cleanName(String name) {
        return name == null ? "blob" : name.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    @GetMapping("/healthz") public ApiResponse<Map<String, String>> healthz() {
        return ApiResponse.ok(Map.of("status", "ok", "backend", "seaweedfs"));
    }
}
