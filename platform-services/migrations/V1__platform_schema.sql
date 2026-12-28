-- 平台公共表：事务性 Outbox、幂等键、死信队列
CREATE TABLE IF NOT EXISTS platform.outbox (
  id BIGSERIAL PRIMARY KEY,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id VARCHAR(128) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  retry_count INT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON platform.outbox (status, next_attempt_at);

CREATE TABLE IF NOT EXISTS platform.dead_letter (
  id BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(128) NOT NULL,
  payload JSONB NOT NULL,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform.idempotency_keys (
  key VARCHAR(255) PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trace Span 表（各层直写，trace-service 查询）
CREATE TABLE IF NOT EXISTS traces.spans (
  id BIGSERIAL PRIMARY KEY,
  trace_id VARCHAR(64) NOT NULL,
  span_id VARCHAR(64) NOT NULL,
  parent_id VARCHAR(64),
  layer VARCHAR(16) NOT NULL,
  service VARCHAR(64) NOT NULL DEFAULT '',
  kind VARCHAR(32) NOT NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'ok',
  ts TIMESTAMPTZ NOT NULL,
  duration_ms DOUBLE PRECISION,
  attrs JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (trace_id, span_id)
);
CREATE INDEX IF NOT EXISTS idx_spans_trace ON traces.spans (trace_id, ts);
CREATE INDEX IF NOT EXISTS idx_spans_ts ON traces.spans (ts DESC);

-- 对象存储元数据（文件本体在 SeaweedFS，PG 只存 key/地址）
CREATE TABLE IF NOT EXISTS storage.objects (
  id BIGSERIAL PRIMARY KEY,
  bucket VARCHAR(64) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  owner_id VARCHAR(128),
  content_type VARCHAR(128),
  size_bytes BIGINT NOT NULL DEFAULT 0,
  sha256 VARCHAR(64),
  s3_url TEXT,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bucket, object_key)
);
CREATE INDEX IF NOT EXISTS idx_objects_tenant ON storage.objects (tenant_id, created_at DESC);

-- 审计日志（append-only：撤销 UPDATE/DELETE 权限；由应用账号仅 INSERT/SELECT）
CREATE TABLE IF NOT EXISTS audit.logs (
  id BIGSERIAL PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trace_id VARCHAR(64),
  actor_id VARCHAR(128),
  actor_type VARCHAR(32),
  tenant_id VARCHAR(64),
  action VARCHAR(128) NOT NULL,
  resource VARCHAR(255),
  result VARCHAR(16) NOT NULL DEFAULT 'success',
  ip VARCHAR(64),
  user_agent TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit.logs (ts DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit.logs (actor_id, ts DESC);

-- 用户中心（用户/角色/租户；不含 API Key，API Key 保留在 L1）
CREATE TABLE IF NOT EXISTS auth.users (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(128) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(128),
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS auth.roles (
  username VARCHAR(128) NOT NULL,
  role VARCHAR(64) NOT NULL,
  PRIMARY KEY (username, role)
);
CREATE TABLE IF NOT EXISTS auth.oauth2_clients (
  client_id VARCHAR(128) PRIMARY KEY,
  client_secret VARCHAR(255),
  redirect_uris TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT 'openid profile roles',
  granted_types TEXT NOT NULL DEFAULT 'authorization_code,refresh_token'
);
CREATE TABLE IF NOT EXISTS auth.oauth2_codes (
  code VARCHAR(255) PRIMARY KEY,
  client_id VARCHAR(128) NOT NULL,
  username VARCHAR(128) NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge VARCHAR(255) NOT NULL,
  code_challenge_method VARCHAR(16) NOT NULL DEFAULT 'S256',
  scope TEXT NOT NULL DEFAULT 'openid profile roles',
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS auth.oauth2_tokens (
  token_hash VARCHAR(128) PRIMARY KEY,
  username VARCHAR(128) NOT NULL,
  token_type VARCHAR(32) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
