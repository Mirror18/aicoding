-- OutboxDispatcher / PlatformMetricsController / IdempotencyFilter 已移除，清理无生产/消费方的遗留表
DROP TABLE IF EXISTS platform.outbox;
DROP TABLE IF EXISTS platform.dead_letter;
