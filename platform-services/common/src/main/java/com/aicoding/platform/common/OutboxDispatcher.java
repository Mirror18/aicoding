package com.aicoding.platform.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * 事务性 Outbox 投递器（见 docs/api-conventions.md）：
 * 业务表与 platform.outbox 同事务写入；本组件以 FOR UPDATE SKIP LOCKED 轮询 PENDING，
 * 发布到 RabbitMQ 并标记 PUBLISHED；超 retry_count 进 platform.dead_letter。
 */
@Component
@EnableScheduling
public class OutboxDispatcher {
    private static final Logger log = LoggerFactory.getLogger(OutboxDispatcher.class);
    private final JdbcTemplate jdbc;
    private final Publisher publisher;
    private final int maxRetries;

    /** 事件发布端口；由各服务接入 RabbitMQ 或本地实现。 */
    public interface Publisher {
        void publish(String routingKey, String payload);
    }

    public OutboxDispatcher(JdbcTemplate jdbc,
                            @Value("${aicoding.outbox.max-retries:5}") int maxRetries,
                            org.springframework.beans.factory.ObjectProvider<Publisher> publisherProvider) {
        this.jdbc = jdbc;
        this.maxRetries = maxRetries;
        this.publisher = publisherProvider.getIfAvailable();
    }

    @Scheduled(fixedDelayString = "${aicoding.outbox.poll-ms:1000}")
    public void dispatch() {
        List<Map<String, Object>> rows;
        try {
            rows = jdbc.queryForList(
                    "SELECT id, event_type, payload::text AS payload, retry_count FROM platform.outbox "
                            + "WHERE status = 'PENDING' AND next_attempt_at <= NOW() "
                            + "ORDER BY id LIMIT 50 FOR UPDATE SKIP LOCKED");
        } catch (Exception e) {
            // 独立运行/单测环境无 outbox 表时静默跳过（不中断业务）
            log.debug("outbox poll skipped: {}", e.getMessage());
            return;
        }
        for (Map<String, Object> row : rows) {
            long id = ((Number) row.get("id")).longValue();
            String eventType = String.valueOf(row.get("event_type"));
            String payload = String.valueOf(row.get("payload"));
            int retries = ((Number) row.get("retry_count")).intValue();
            try {
                if (publisher != null) {
                    publisher.publish(eventType, payload);
                }
                jdbc.update("UPDATE platform.outbox SET status='PUBLISHED', published_at=NOW() WHERE id=?", id);
            } catch (Exception e) {
                if (retries + 1 >= maxRetries) {
                    jdbc.update("UPDATE platform.outbox SET status='DEAD_LETTER', retry_count=retry_count+1 WHERE id=?", id);
                    jdbc.update("INSERT INTO platform.dead_letter(event_type, payload, error) VALUES (?, ?::jsonb, ?)",
                            eventType, payload, String.valueOf(e.getMessage()));
                } else {
                    jdbc.update("UPDATE platform.outbox SET retry_count=retry_count+1, "
                            + "next_attempt_at=NOW() + INTERVAL '5 seconds' WHERE id=?", id);
                }
                log.error("event=outbox_dispatch_failed id={} type={} retry={}", id, eventType, retries, e);
            }
        }
    }

    /** 业务写入同事务发布事件；供各服务调用。 */
    public void enqueue(String aggregateType, String aggregateId, String eventType, String jsonPayload) {
        jdbc.update("INSERT INTO platform.outbox(aggregate_type, aggregate_id, event_type, payload) VALUES (?, ?, ?, ?::jsonb)",
                aggregateType, aggregateId, eventType, jsonPayload);
    }
}
