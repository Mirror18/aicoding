package com.aicoding.storage;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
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
import java.nio.file.*;
import java.time.Duration;
import java.util.*;

/** 对象存储：文件本体存 SeaweedFS(S3)，PG storage.objects 只存元数据与对象地址；本地目录兜底。 */
@RestController
@RequestMapping("/api/storage")
public class StorageController {
    private final JdbcTemplate jdbc;
    @Value("${aicoding.storage.s3-endpoint}") private String endpoint;
    @Value("${aicoding.storage.bucket}") private String bucket;
    @Value("${aicoding.storage.access-key}") private String accessKey;
    @Value("${aicoding.storage.secret-key}") private String secretKey;
    @Value("${aicoding.storage.local-dir}") private String localDir;
    @Value("${aicoding.storage.backend:service}") private String backend;
    private S3Client s3;
    private S3Presigner presigner;

    public StorageController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @PostConstruct
    public void init() {
        try {
            var creds = StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey));
            s3 = S3Client.builder()
                    .endpointOverride(URI.create(endpoint))
                    .region(Region.US_EAST_1)
                    .credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                    .build();
            presigner = S3Presigner.builder().endpointOverride(URI.create(endpoint))
                    .region(Region.US_EAST_1).credentialsProvider(creds)
                    .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build()).build();
            if (!s3.listBuckets().buckets().stream().anyMatch(b -> b.name().equals(bucket))) {
                s3.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
            }
        } catch (Exception e) {
            System.err.println("S3 init failed, using local dir fallback: " + e.getMessage());
            s3 = null;
        }
    }

    @PostMapping("/objects")
    public Map<String, Object> upload(@RequestParam("file") MultipartFile file,
                                      @RequestParam(name="tenant", defaultValue = "default") String tenant,
                                      @RequestParam(name="path", defaultValue = "") String path) throws Exception {
        String key = (path.isBlank() ? "" : path.replaceAll("^/+|/+$", "") + "/")
                + UUID.randomUUID().toString().replace("-", "") + "-" + cleanName(file.getOriginalFilename());
        byte[] data = file.getBytes();
        String url = putObject(key, data, file.getContentType());
        jdbc.update("INSERT INTO storage.objects(bucket, object_key, tenant_id, content_type, size_bytes, s3_url) " +
                        "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (bucket, object_key) DO UPDATE SET size_bytes=EXCLUDED.size_bytes, s3_url=EXCLUDED.s3_url",
                bucket, key, tenant, file.getContentType(), (long) data.length, url);
        return Map.of("bucket", bucket, "key", key, "tenant_id", tenant,
                "size_bytes", data.length, "url", url, "content_type", file.getContentType() == null ? "" : file.getContentType());
    }

    @GetMapping("/objects")
    public Map<String, Object> list(@RequestParam(name="tenant", defaultValue = "default") String tenant,
                                    @RequestParam(name="limit", defaultValue="100") int limit) {
        var rows = jdbc.queryForList("SELECT bucket, object_key, tenant_id, content_type, size_bytes, s3_url, created_at " +
                "FROM storage.objects WHERE tenant_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT ?", tenant, limit);
        return Map.of("total", rows.size(), "items", rows);
    }

    @GetMapping("/objects/**")
    public ResponseEntity<byte[]> download(jakarta.servlet.http.HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        var rows = jdbc.queryForList("SELECT content_type, s3_url FROM storage.objects WHERE bucket=? AND object_key=? AND status='ACTIVE'", bucket, key);
        if (rows.isEmpty()) return ResponseEntity.notFound().build();
        String contentType = (String) rows.get(0).get("content_type");
        byte[] data = getObject(key);
        if (data == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().header("Content-Type", contentType == null ? "application/octet-stream" : contentType).body(data);
    }

    @DeleteMapping("/objects/**")
    public Map<String, Object> delete(jakarta.servlet.http.HttpServletRequest request) {
        String key = request.getRequestURI().substring("/api/storage/objects/".length());
        if (s3 != null) {
            try { s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build()); } catch (Exception ignored) { }
        }
        try { Files.deleteIfExists(Paths.get(localDir, key)); } catch (Exception ignored) { }
        int n = jdbc.update("UPDATE storage.objects SET status='DELETED' WHERE bucket=? AND object_key=?", bucket, key);
        return Map.of("deleted", n, "key", key);
    }

    @GetMapping("/presign")
    public Map<String, Object> presign(@RequestParam(name = "key") String key,
                                       @RequestParam(name="method", defaultValue = "GET") String method,
                                       @RequestParam(name="expiresSeconds", defaultValue="900") int expiresSeconds) {
        if (presigner == null) return Map.of("url", "/api/storage/objects/" + key, "method", method, "expires_in", expiresSeconds);
        Duration ttl = Duration.ofSeconds(expiresSeconds);
        String url = method.equalsIgnoreCase("PUT")
                ? presigner.presignPutObject(PutObjectPresignRequest.builder()
                        .signatureDuration(ttl).putObjectRequest(PutObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString()
                : presigner.presignGetObject(GetObjectPresignRequest.builder()
                        .signatureDuration(ttl).getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString();
        return Map.of("url", url, "method", method, "expires_in", expiresSeconds);
    }

    private String putObject(String key, byte[] data, String contentType) {
        if (s3 == null) {
            try {
                Path p = Paths.get(localDir, key);
                Files.createDirectories(p.getParent());
                Files.write(p, data);
                return "/api/storage/objects/" + key;
            } catch (Exception e) { throw new RuntimeException(e); }
        }
        s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key)
                .contentType(contentType == null ? "application/octet-stream" : contentType).build(),
                RequestBody.fromBytes(data));
        return endpoint + "/" + bucket + "/" + key;
    }

    private byte[] getObject(String key) {
        if (s3 != null) {
            try { return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build()).asByteArray(); }
            catch (Exception ignored) { }
        }
        try { return Files.readAllBytes(Paths.get(localDir, key)); } catch (Exception e) { return null; }
    }

    private String cleanName(String name) {
        return name == null ? "blob" : name.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    @GetMapping("/healthz") public Map<String, String> healthz() { return Map.of("status", "ok", "backend", s3 == null ? "local" : "seaweedfs"); }
}
