package com.aicoding.storage;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.RequestContext;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** 对象存储业务：S3 客户端生命周期 + 上传/下载/列表/删除/预签名 + 元数据落库。 */
@Service
public class StorageService {
    private static final long MAX_UPLOAD_BYTES = 100L * 1024 * 1024;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "application/octet-stream", "text/plain", "text/markdown", "text/csv", "application/json",
            "application/pdf", "application/zip", "image/png", "image/jpeg", "image/gif", "image/webp");

    private final StorageObjectRepository repo;
    private final String endpoint;
    private final String bucket;
    private final String accessKey;
    private final String secretKey;
    private final String publicEndpoint;
    private S3Client s3;
    private S3Presigner presigner;

    public StorageService(
            StorageObjectRepository repo,
            @Value("${aicoding.storage.s3-endpoint}") String endpoint,
            @Value("${aicoding.storage.bucket}") String bucket,
            @Value("${aicoding.storage.access-key}") String accessKey,
            @Value("${aicoding.storage.secret-key}") String secretKey,
            @Value("${aicoding.storage.public-endpoint:${AICODING_S3_PUBLIC_ENDPOINT:http://127.0.0.1:8333}}") String publicEndpoint) {
        this.repo = repo;
        this.endpoint = endpoint;
        this.bucket = bucket;
        this.accessKey = accessKey;
        this.secretKey = secretKey;
        this.publicEndpoint = publicEndpoint;
    }

    @PostConstruct
    public void init() {
        try {
            String publishEndpoint = publicEndpoint == null || publicEndpoint.isBlank() ? endpoint : publicEndpoint;
            var creds = StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey));
            s3 = S3Client.builder()
                    .endpointOverride(URI.create(endpoint))
                    .region(Region.US_EAST_1)
                    .credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                    .build();
            presigner = S3Presigner.builder().endpointOverride(URI.create(publishEndpoint))
                    .region(Region.US_EAST_1).credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build()).build();
            if (!s3.listBuckets().buckets().stream().anyMatch(b -> b.name().equals(bucket))) {
                s3.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
            }
        } catch (Exception e) {
            throw new IllegalStateException("SeaweedFS S3 初始化失败（endpoint=" + endpoint + ", bucket=" + bucket + "）: " + e.getMessage(), e);
        }
    }

    public Map<String, Object> upload(MultipartFile file, String tenant, String path) throws Exception {
        String effectiveTenant = RequestContext.tenantId();
        if (file.isEmpty() || file.getSize() > MAX_UPLOAD_BYTES) {
            throw new ApiException(413, "invalid_request_error", "PAYLOAD_TOO_LARGE", "文件大小须在 1B–100MB 之间");
        }
        String contentType = file.getContentType() == null
                ? "application/octet-stream" : file.getContentType().split(";")[0].trim();
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new ApiException(415, "invalid_request_error", "UNSUPPORTED_MEDIA_TYPE", "不支持的文件类型: " + contentType);
        }
        String safePath = validatePath(path);
        String key = (safePath.isEmpty() ? "" : safePath + "/")
                + UUID.randomUUID().toString().replace("-", "") + "-" + cleanName(file.getOriginalFilename());
        byte[] data = file.getBytes();
        String url = putObject(key, data, contentType);
        repo.upsert(bucket, key, effectiveTenant, contentType, data.length, url);
        return Map.of("bucket", bucket, "key", key, "tenant_id", effectiveTenant,
                "size_bytes", data.length, "url", url, "content_type", contentType);
    }

    public List<Map<String, Object>> list(int limit) {
        int effectiveLimit = Math.min(limit, 1000);
        return repo.listActive(RequestContext.tenantId(), effectiveLimit);
    }

    public Map<String, Object> downloadMeta(String key) {
        var meta = repo.findActive(bucket, key);
        if (meta == null) throw ApiException.notFound("存储对象不存在");
        RequestContext.requireTenant((String) meta.get("tenant_id"));
        return meta;
    }

    public byte[] downloadBytes(String key) {
        byte[] data = getObject(key);
        if (data == null) throw ApiException.notFound("存储对象不存在");
        return data;
    }

    public Map<String, Object> delete(String key) {
        String tenant = repo.findTenant(bucket, key);
        if (tenant == null) throw ApiException.notFound("存储对象不存在");
        RequestContext.requireTenant(tenant);
        try {
            s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
        } catch (Exception e) {
            throw new ApiException(502, "upstream_error", "UPSTREAM_UNAVAILABLE", "对象存储删除失败: " + e.getMessage());
        }
        int n = repo.markDeleted(bucket, key);
        return Map.of("deleted", n, "key", key);
    }

    public Map<String, Object> presign(String key, String method, int expiresSeconds) {
        RequestContext.requireRole("admin", "operator", "service");
        String tenant = repo.findTenant(bucket, key);
        if (tenant != null) RequestContext.requireTenant(tenant);
        if (!method.equalsIgnoreCase("GET") && !method.equalsIgnoreCase("PUT")) {
            throw new ApiException(400, "invalid_request_error", "INVALID_ENUM", "method 仅支持 GET 或 PUT");
        }
        Duration ttl = Duration.ofSeconds(expiresSeconds);
        String url = method.equalsIgnoreCase("PUT")
                ? presigner.presignPutObject(PutObjectPresignRequest.builder()
                        .signatureDuration(ttl)
                        .putObjectRequest(PutObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString()
                : presigner.presignGetObject(GetObjectPresignRequest.builder()
                        .signatureDuration(ttl)
                        .getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString();
        return Map.of("url", url, "method", method, "expires_in", expiresSeconds);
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
        try {
            validatePath(key);
        } catch (ApiException e) {
            return null;
        }
        try {
            return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build()).asByteArray();
        } catch (NoSuchKeyException e) {
            return null;
        } catch (Exception e) {
            throw new ApiException(502, "upstream_error", "UPSTREAM_UNAVAILABLE", "对象存储读取失败: " + e.getMessage());
        }
    }

    private String cleanName(String name) {
        return name == null ? "blob" : name.replaceAll("[^A-Za-z0-9._-]", "_");
    }
}
