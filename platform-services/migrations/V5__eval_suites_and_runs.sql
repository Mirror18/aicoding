-- 1. 创建 eval schema
CREATE SCHEMA IF NOT EXISTS eval;

-- 2. 评测套件定义主表
CREATE TABLE IF NOT EXISTS eval.suites (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    target_layer VARCHAR(16) NOT NULL DEFAULT 'L2',
    description TEXT,
    timeout_seconds DOUBLE PRECISION NOT NULL DEFAULT 30.0,
    weight_tool NUMERIC(3, 2) NOT NULL DEFAULT 0.35,
    weight_task NUMERIC(3, 2) NOT NULL DEFAULT 0.35,
    weight_citation NUMERIC(3, 2) NOT NULL DEFAULT 0.10,
    weight_judge NUMERIC(3, 2) NOT NULL DEFAULT 0.20,
    min_total_score NUMERIC(3, 2) NOT NULL DEFAULT 0.80,
    require_critical_pass BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. 评测用例集明细表
CREATE TABLE IF NOT EXISTS eval.cases (
    id VARCHAR(64) PRIMARY KEY,
    suite_id VARCHAR(64) NOT NULL REFERENCES eval.suites(id) ON DELETE CASCADE,
    case_name VARCHAR(128) NOT NULL,
    category VARCHAR(32) NOT NULL, -- single_tool / multi_tool / safety / refusal / reasoning
    task_prompt TEXT NOT NULL,
    expected_tools TEXT,
    expected_output TEXT,
    is_critical BOOLEAN NOT NULL DEFAULT FALSE,
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eval_cases_suite ON eval.cases(suite_id, order_index);

-- 4. 评测批次执行记录表
CREATE TABLE IF NOT EXISTS eval.runs (
    run_id VARCHAR(64) PRIMARY KEY,
    suite_id VARCHAR(64) NOT NULL REFERENCES eval.suites(id) ON DELETE CASCADE,
    tested_model VARCHAR(128) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'completed',
    total_cases INT NOT NULL DEFAULT 0,
    passed_cases INT NOT NULL DEFAULT 0,
    pass_rate NUMERIC(4, 3) NOT NULL DEFAULT 0.0,
    overall_score NUMERIC(4, 3) NOT NULL DEFAULT 0.0,
    is_baseline BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. 用例打分详情流水表
CREATE TABLE IF NOT EXISTS eval.case_results (
    id BIGSERIAL PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL REFERENCES eval.runs(run_id) ON DELETE CASCADE,
    case_id VARCHAR(64) NOT NULL REFERENCES eval.cases(id) ON DELETE CASCADE,
    actual_output TEXT,
    score NUMERIC(3, 2) NOT NULL DEFAULT 0.0,
    is_passed BOOLEAN NOT NULL DEFAULT FALSE,
    latency_ms INT NOT NULL DEFAULT 0,
    tokens_used INT NOT NULL DEFAULT 0,
    judge_comment TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eval_case_results_run ON eval.case_results(run_id);

-- 6. 初始化 standard-l2-suite 套件
INSERT INTO eval.suites (id, name, target_layer, description, min_total_score)
VALUES ('standard-l2-suite', 'L2 Agent 标准工业级评测套件', 'L2', '覆盖单工具、多工具、安全拒答与复杂推理 34 条基准用例', 0.80)
ON CONFLICT (id) DO NOTHING;
