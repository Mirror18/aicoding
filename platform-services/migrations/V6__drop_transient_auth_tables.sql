-- 短期状态下沉 Redis（单一口径，不做 PG 兜底）：
--   auth.oauth2_tokens（refresh token）→ Redis aicoding:auth:refresh:*
--   auth.oauth2_codes（PKCE 授权码）   → Redis aicoding:auth:code:*
--   platform.idempotency_keys（全仓库无引用，网关幂等已在 Redis）
DROP TABLE IF EXISTS auth.oauth2_tokens;
DROP TABLE IF EXISTS auth.oauth2_codes;
DROP TABLE IF EXISTS platform.idempotency_keys;

-- l3.idempotency_records 精简：响应体缓存移到 Redis（aicoding:l3:idem:*），
-- PG 仅保留幂等键生命周期（Durable 语义）；output_json 已由 V2 改为 cached_response。
ALTER TABLE l3.idempotency_records ALTER COLUMN cached_response DROP NOT NULL;
