package com.aicoding.audit;

import com.aicoding.platform.common.ApiException;
import com.aicoding.platform.common.PageData;
import com.aicoding.platform.common.RequestContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 审计业务：事件归一化写入、分页查询、JSONL 导出与保留期清理。 */
@Service
public class AuditService {
    private static final Logger log = LoggerFactory.getLogger(AuditService.class);
    private final AuditRepository repo;
    private final ObjectMapper mapper = new ObjectMapper();
    private final int retentionDays;

    public AuditService(AuditRepository repo,
                        @Value("${aicoding.audit.retention-days:365}") int retentionDays) {
        this.repo = repo;
        this.retentionDays = retentionDays;
    }

    public record EventInput(String action, String actorType, String resource, String result,
                             Object detail, String ip, String userAgent) {}

    public Map<String, Object> record(EventInput input) {
        String action = input.action() == null || input.action().isBlank() ? "unknown" : input.action();
        String actor = RequestContext.userId() != null ? RequestContext.userId() : "anonymous";
        String type = input.actorType() == null || input.actorType().isBlank() ? "user" : input.actorType();
        String resource = input.resource() == null ? "" : input.resource();
        String result = input.result() == null || input.result().isBlank() ? "success" : input.result();
        String httpMethod = null;
        String requestPath = null;
        String entityId = null;
        String oldValue = null;
        String newValue = null;
        if (input.detail() instanceof Map<?, ?> detailMap) {
            httpMethod = str(detailMap.get("http_method"));
            requestPath = str(detailMap.get("request_path"));
            entityId = str(detailMap.get("entity_id"));
            oldValue = str(detailMap.get("old_value"));
            newValue = str(detailMap.get("new_value"));
        } else if (input.detail() != null) {
            try {
                newValue = mapper.writeValueAsString(input.detail());
            } catch (Exception e) {
                throw ApiException.badRequest("detail 无法序列化为 JSON");
            }
        }
        repo.insert(new AuditRepository.EventRow(
                RequestContext.traceId(), actor, type, RequestContext.tenantId(),
                action, resource, result, input.ip(), input.userAgent(),
                httpMethod, requestPath, entityId, oldValue, newValue));
        return Map.of("recorded", true);
    }

    public PageData<Map<String, Object>> logs(int limit, String actor, String action, String result,
                                              String tenant, String from, String to, Long cursor) {
        int effectiveLimit = Math.min(limit, 1000);
        List<Object> args = new ArrayList<>();
        String cond = AuditRepository.whereClause(args, actor, action, result, tenant, from, to);
        List<Object> pageArgs = new ArrayList<>(args);
        if (cursor != null) {
            cond += " AND id < ?";
            pageArgs.add(cursor);
        }
        var rows = repo.query(cond, pageArgs, effectiveLimit);
        boolean hasMore = rows.size() >= effectiveLimit;
        Long nextCursor = hasMore && !rows.isEmpty()
                ? ((Number) rows.get(rows.size() - 1).get("id")).longValue() : null;
        Long total = cursor == null ? repo.count(cond, args) : null;
        return PageData.of(rows, total, effectiveLimit,
                nextCursor == null ? null : String.valueOf(nextCursor), hasMore);
    }

    public String export(int limit, String actor, String action, String from, String to) {
        int effectiveLimit = Math.min(limit, 50000);
        List<Object> args = new ArrayList<>();
        String cond = AuditRepository.whereClause(args, actor, action, null, null, from, to);
        var rows = repo.query(cond, args, effectiveLimit);
        StringBuilder sb = new StringBuilder();
        try {
            for (var row : rows) sb.append(mapper.writeValueAsString(row)).append('\n');
        } catch (Exception e) {
            throw new ApiException(500, "internal_error", "INTERNAL_ERROR", "审计导出序列化失败");
        }
        return sb.toString();
    }

    public void scheduledCleanup() {
        try {
            int deleted = repo.deleteOlderThan(retentionDays);
            if (deleted > 0) {
                log.info("audit retention cleanup: deleted={}, retention_days={}", deleted, retentionDays);
            }
        } catch (Exception e) {
            log.warn("event=degrade component=audit_retention reason=cleanup_failed error={}", e.getMessage());
        }
    }

    public int retentionDays() {
        return retentionDays;
    }

    private static String str(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
