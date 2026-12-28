-- 1. 创建 billing schema
CREATE SCHEMA IF NOT EXISTS billing;

-- 2. 企业租户主表
CREATE TABLE IF NOT EXISTS auth.tenants (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    plan_tier VARCHAR(32) NOT NULL DEFAULT 'standard',
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    monthly_token_quota BIGINT NOT NULL DEFAULT 50000000,
    max_concurrent_agents INT NOT NULL DEFAULT 10,
    max_storage_mb INT NOT NULL DEFAULT 102400,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 初始化默认租户
INSERT INTO auth.tenants (id, name, plan_tier, status)
VALUES ('default', 'Default Organization', 'enterprise', 'active')
ON CONFLICT (id) DO NOTHING;

-- 3. 租户成员关系表
CREATE TABLE IF NOT EXISTS auth.tenant_members (
    tenant_id VARCHAR(64) NOT NULL REFERENCES auth.tenants(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    member_role VARCHAR(32) NOT NULL DEFAULT 'member',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, user_id)
);

-- 初始化默认管理员的租户归属
INSERT INTO auth.tenant_members (tenant_id, user_id, member_role)
SELECT 'default', id, 'owner' FROM auth.users WHERE username = 'admin'
ON CONFLICT DO NOTHING;

-- 4. 原子权限点表
CREATE TABLE IF NOT EXISTS auth.permissions (
    code VARCHAR(64) PRIMARY KEY,
    module VARCHAR(32) NOT NULL,
    description VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 初始化基础权限点
INSERT INTO auth.permissions (code, module, description) VALUES
  ('l1:model:invoke', 'l1', '调用模型网关接口'),
  ('l1:backend:manage', 'l1', '管理模型后端渠道与Key'),
  ('l2:agent:run', 'l2', '运行智能体任务'),
  ('l3:workflow:manage', 'l3', '设计与部署工作流'),
  ('l4:space:read', 'l4', '查询知识空间内容'),
  ('l4:space:write', 'l4', '上传与切片知识库文档'),
  ('l5:eval:execute', 'l5', '执行质量评测飞轮'),
  ('billing:wallet:manage', 'billing', '账户充值与额度划拨')
ON CONFLICT (code) DO NOTHING;

-- 5. 角色与权限关联表
CREATE TABLE IF NOT EXISTS auth.role_permissions (
    role_name VARCHAR(64) NOT NULL,
    permission_code VARCHAR(64) NOT NULL REFERENCES auth.permissions(code) ON DELETE CASCADE,
    PRIMARY KEY (role_name, permission_code)
);

INSERT INTO auth.role_permissions (role_name, permission_code)
SELECT 'admin', code FROM auth.permissions
ON CONFLICT DO NOTHING;

-- 6. 租户钱包账户表
CREATE TABLE IF NOT EXISTS billing.tenant_wallets (
    tenant_id VARCHAR(64) PRIMARY KEY REFERENCES auth.tenants(id) ON DELETE CASCADE,
    balance_usd NUMERIC(12, 6) NOT NULL DEFAULT 100.0,
    frozen_balance_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0,
    credit_line_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0,
    total_consumed_usd NUMERIC(14, 6) NOT NULL DEFAULT 0.0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO billing.tenant_wallets (tenant_id, balance_usd)
VALUES ('default', 1000.0)
ON CONFLICT (tenant_id) DO NOTHING;

-- 7. 模型用量日汇总预聚合表
CREATE TABLE IF NOT EXISTS billing.daily_usage_summaries (
    tenant_id VARCHAR(64) NOT NULL REFERENCES auth.tenants(id) ON DELETE CASCADE,
    stat_date DATE NOT NULL,
    backend_name VARCHAR(64) NOT NULL,
    model_name VARCHAR(128) NOT NULL,
    total_requests INT NOT NULL DEFAULT 0,
    success_requests INT NOT NULL DEFAULT 0,
    total_prompt_tokens BIGINT NOT NULL DEFAULT 0,
    total_completion_tokens BIGINT NOT NULL DEFAULT 0,
    total_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0,
    avg_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    PRIMARY KEY (tenant_id, stat_date, backend_name, model_name)
);
CREATE INDEX IF NOT EXISTS idx_billing_summary_date ON billing.daily_usage_summaries(stat_date DESC);
