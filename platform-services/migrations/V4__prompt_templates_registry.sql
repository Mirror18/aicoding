-- 1. 创建 prompt schema
CREATE SCHEMA IF NOT EXISTS prompt;

-- 2. 提示词模版主表
CREATE TABLE IF NOT EXISTS prompt.templates (
    id VARCHAR(64) PRIMARY KEY,
    code VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(128) NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'agent',
    active_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
    description TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. 提示词版本明细与历史表
CREATE TABLE IF NOT EXISTS prompt.template_versions (
    template_id VARCHAR(64) NOT NULL REFERENCES prompt.templates(id) ON DELETE CASCADE,
    version VARCHAR(32) NOT NULL,
    system_prompt TEXT NOT NULL,
    user_prompt_template TEXT,
    temperature NUMERIC(3, 2) NOT NULL DEFAULT 0.0,
    top_p NUMERIC(3, 2) NOT NULL DEFAULT 1.0,
    changelog TEXT,
    author VARCHAR(128) NOT NULL DEFAULT 'system',
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (template_id, version)
);

-- 4. 预置生产系统提示词资产
INSERT INTO prompt.templates (id, code, name, category, active_version, description)
VALUES 
  ('tpl_agent_default', 'agent.default', '通用编程智能体人设', 'agent', '1.0.0', 'L2 Agent 默认思考人设'),
  ('tpl_nli_verifier', 'verifier.nli', 'RAG 引用蕴含验证器', 'nli', '1.0.0', 'L4 证据可信度判定')
ON CONFLICT (id) DO NOTHING;

INSERT INTO prompt.template_versions (template_id, version, system_prompt, changelog, author)
VALUES 
  ('tpl_agent_default', '1.0.0', '你是一个严谨的高级编程智能体。在解决任务时优先使用工具验证事实，代码修改精准稳健，不引入非必要的破坏性变更。', '初始生产版本', 'system'),
  ('tpl_nli_verifier', '1.0.0', '请严格根据所给参考证据，判断声明内容是否完全可信。输出判决：entailment, neutral, contradiction。', '初始生产版本', 'system')
ON CONFLICT (template_id, version) DO NOTHING;
