-- 平台服务关系化规范：Trace Span 键值属性子表与审计日志字段平铺

-- 1. Trace Span 键值属性子表 (替代 attrs JSONB)
ALTER TABLE traces.spans DROP COLUMN IF EXISTS attrs;

CREATE TABLE IF NOT EXISTS traces.span_attributes (
    trace_id VARCHAR(64) NOT NULL,
    span_id VARCHAR(64) NOT NULL,
    attr_key VARCHAR(128) NOT NULL,
    attr_value TEXT NOT NULL,
    PRIMARY KEY (trace_id, span_id, attr_key)
);
CREATE INDEX IF NOT EXISTS idx_span_attrs_lookup ON traces.span_attributes(attr_key, attr_value);

-- 2. 审计日志字段平铺 (替代 detail JSONB)
ALTER TABLE audit.logs 
  DROP COLUMN IF EXISTS detail,
  ADD COLUMN IF NOT EXISTS client_ip VARCHAR(45),
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS http_method VARCHAR(10),
  ADD COLUMN IF NOT EXISTS request_path VARCHAR(512),
  ADD COLUMN IF NOT EXISTS entity_id VARCHAR(128),
  ADD COLUMN IF NOT EXISTS old_value TEXT,
  ADD COLUMN IF NOT EXISTS new_value TEXT;
