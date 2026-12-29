# aicoding 全景关系型数据库设计规约（去本地文件化与生产级数据中枢）

> **设计版本**：v2.1（2026-12-29，按 Flyway 迁移与运行库核对）  
> **核心原则**：
> 1. **最小文件驻留原则**：本地磁盘/文件系统仅允许存放**大二进制/上传文件本体**（下沉至 SeaweedFS）、**非结构化流式日志**（下沉至 Loki）以及**构建产物/模型权重**。所有业务配置、提示词模版、评测套件基线、多租户配额、计量账单、工作流图定义等全部进入 PostgreSQL 强类型数据表统一管理。
> 2. **完全去 JSONB 原则**：核心业务数据杜绝弱类型 JSONB 堆砌，严格遵守关系模型规范（3NF），通过平铺属性列与规范化关联子表，保障强类型校验、外键级联与毫秒级索引性能。当前运行库 `jsonb` 列数为 0（含 `traces.span_attributes`、`audit.logs` 平铺列）；`platform.outbox` / `platform.dead_letter` / `platform.idempotency_keys` 已于 `platform-services/migrations/V7` 删除。

---

## 一、系统数据架构全景领域划分

全库共 **12 个 Schema、56 张标准关系表**（2026-12-29 迁移与 `information_schema` 实测一致）：

```
┌────────────────────────────────────────────────────────────────────────┐
│                        aicoding 数据中枢 (PostgreSQL 17)                │
└────────────────────────────────────────────────────────────────────────┘
  ├── [auth] 租户与组织权限中心 (7 表)
  │     tenants / tenant_members / users / roles / permissions / role_permissions / oauth2_clients
  ├── [billing] 计量与计费中心 (2 表)
  │     tenant_wallets / daily_usage_summaries
  ├── [prompt] 提示词资产管理中心 (2 表)
  │     templates / template_versions
  ├── [l1] 模型网关与路由中心 (5 表)
  │     backends / backend_models / backend_headers / api_keys / usage
  ├── [l2] 智能体运行时 (3 表) · [l3] 工作流 DAG 引擎 (13 表)
  │     l2: runs / turns / tool_calls
  │     l3: workflows / workflow_nodes / workflow_edges / workflow_runs / workflow_run_variables /
  │         workflow_metadata / workflow_node_branches / workflow_node_io / step_runs /
  │         approvals / approval_payload_items / schedules / idempotency_records
  ├── [l4] 知识空间与 RAG 应用中心 (16 表)
  │     spaces / source_artifacts / chunks (pgvector) / evidences / tasks / task_params /
  │     task_steps / task_step_arguments / task_citations / task_degradations / diff_patches /
  │     chat_threads / chat_thread_spaces / chat_messages / chat_feedbacks / space_stats_daily
  ├── [eval] 评测飞轮与质检门禁 (4 表)
  │     suites / cases / runs / case_results
  └── [platform] 公共基础设施 (storage 1 / traces 2 / audit 1)
        storage.objects / traces.spans / traces.span_attributes / audit.logs
```

## 二、详细领域数据字典与 DDL 架构

### 领域 1：`auth` 租户、组织与 RBAC 权限中心

#### 1.1 `auth.tenants`（企业租户主表）
*取代在各配置中硬编码的单机 tenant-id，承载多租户资源配额与生命周期。*

| 列名 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | VARCHAR(64) | PK | 租户唯一标识（如 `tenant_corp_01`） |
| `name` | VARCHAR(128) | NOT NULL | 企业/租户全称 |
| `plan_tier` | VARCHAR(32) | NOT NULL DEFAULT 'standard' | 订阅套餐（free / standard / enterprise） |
| `status` | VARCHAR(16) | NOT NULL DEFAULT 'active' | 状态（active / suspended / expired） |
| `monthly_token_quota` | BIGINT | NOT NULL DEFAULT 50000000 | 月度 Token 硬配额（-1 为无限制） |
| `max_concurrent_agents`| INT | NOT NULL DEFAULT 10 | 允许并发运行的 Agent 数量上限 |
| `max_storage_mb` | INT | NOT NULL DEFAULT 102400 | 对象存储容量上限（MB） |
| `expires_at` | TIMESTAMPTZ | NULL | 租约到期时间 |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | 创建时间 |

#### 1.2 `auth.tenant_members`（租户成员与归属关联表）
*实现一对多组织结构与团队成员管理。*
* **复合主键**：`(tenant_id, user_id)`
* **字段**：`tenant_id (FK)`, `user_id (FK)`, `member_role VARCHAR(32)` (owner/admin/member/viewer), `joined_at TIMESTAMPTZ`。

#### 1.3 `auth.permissions` & `auth.role_permissions`（原子功能权限点）
*取代硬编码的简单 `ROLE_ADMIN`，实现细粒度接口和资源鉴权。*
* **`auth.permissions`**：`code VARCHAR(64) PK`（如 `l1:key:create`, `l4:space:write`, `l3:workflow:deploy`）、`module VARCHAR(32)`、`description VARCHAR(255)`。
* **`auth.role_permissions`**：`(role_name, permission_code)` 联合主键。

---

### 领域 2：`billing` 计量与计费中心（取代离线手工算费）

#### 2.1 `billing.tenant_wallets`（租户资金与余额账户）
* **主键**：`tenant_id VARCHAR(64) PK REFERENCES auth.tenants(id)`
* **字段**：
  * `balance_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0`（账户可用美元余额）
  * `frozen_balance_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0`（并发运行中冻结的保证金）
  * `credit_line_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0`（授信透支额度）
  * `total_consumed_usd NUMERIC(14, 6) NOT NULL DEFAULT 0.0`（历史累计消耗总额）
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

#### 2.2 `billing.daily_usage_summaries`（模型用量日汇总预聚合表）
*解决数千万调用流水 `l1.usage` 无法秒级生成财务报表的性能痛点，夜间定时作业生成。*
* **联合主键**：`(tenant_id, stat_date, backend_name, model_name)`
* **字段**：
  * `total_requests INT NOT NULL DEFAULT 0`（总请求次数）
  * `success_requests INT NOT NULL DEFAULT 0`（成功请求次数）
  * `total_prompt_tokens BIGINT NOT NULL DEFAULT 0`（输入 Token 汇总）
  * `total_completion_tokens BIGINT NOT NULL DEFAULT 0`（生成 Token 汇总）
  * `total_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0.0`（当日结算成本）
  * `avg_latency_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0`（平均延迟）

---

### 领域 3：`prompt` 提示词资产管理中心（代码与磁盘完全脱钩）

#### 3.1 `prompt.templates`（提示词主表）
* **主键**：`id VARCHAR(64) PK`
* **字段**：
  * `code VARCHAR(64) NOT NULL UNIQUE`（全局唯一代号，如 `agent.coding.system_prompt`）
  * `name VARCHAR(128) NOT NULL`（显示名称）
  * `category VARCHAR(32) NOT NULL`（agent / summarizer / nli / coding / test）
  * `active_version VARCHAR(32) NOT NULL DEFAULT '1.0.0'`（线上当前激活的版本号）
  * `description TEXT`
  * `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

#### 3.2 `prompt.template_versions`（版本明细与历史回滚表）
* **联合主键**：`(template_id, version)`
* **字段**：
  * `template_id VARCHAR(64) NOT NULL REFERENCES prompt.templates(id) ON DELETE CASCADE`
  * `version VARCHAR(32) NOT NULL`（语义化版本，如 `1.0.1`）
  * `system_prompt TEXT NOT NULL`（系统人设指令正文）
  * `user_prompt_template TEXT`（可选的用户输入拼接模板，支持 `{{variable}}` 语法）
  * `temperature NUMERIC(3,2) DEFAULT 0.0`
  * `top_p NUMERIC(3,2) DEFAULT 1.0`
  * `changelog TEXT`（版本改动说明）
  * `author VARCHAR(128)`（作者）
  * `is_published BOOLEAN NOT NULL DEFAULT FALSE`（是否已发布）
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

---

### 领域 4：`eval` 评测飞轮与质检门禁（取代本地 `suites/*.yaml` 与 `baselines/*.json`）

#### 4.1 `eval.suites`（评测套件主表）
* **主键**：`id VARCHAR(64) PK`（如 `standard-l2-suite`）
* **字段**：
  * `name VARCHAR(128) NOT NULL`
  * `target_layer VARCHAR(16) NOT NULL`（L1 / L2 / L3 / L4）
  * `timeout_seconds DOUBLE PRECISION NOT NULL DEFAULT 30.0`
  * `weight_tool NUMERIC(3,2) NOT NULL DEFAULT 0.35`
  * `weight_task NUMERIC(3,2) NOT NULL DEFAULT 0.35`
  * `weight_citation NUMERIC(3,2) NOT NULL DEFAULT 0.10`
  * `weight_judge NUMERIC(3,2) NOT NULL DEFAULT 0.20`
  * `min_total_score NUMERIC(3,2) NOT NULL DEFAULT 0.80`（及格分数门禁）
  * `require_critical_pass BOOLEAN NOT NULL DEFAULT TRUE`（安全与拒答是否一票否决）
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

#### 4.2 `eval.cases`（测试用例集明细表）
* **主键**：`id VARCHAR(64) PK`（如 `single_calc_multiply`）
* **字段**：
  * `suite_id VARCHAR(64) NOT NULL REFERENCES eval.suites(id) ON DELETE CASCADE`
  * `case_name VARCHAR(128) NOT NULL`
  * `category VARCHAR(32) NOT NULL`（single_tool / multi_tool / safety / refusal / reasoning）
  * `task_prompt TEXT NOT NULL`（用例测试指令）
  * `expected_tools TEXT`（期望调用的工具名称）
  * `expected_output TEXT`（期望答案或关键词断言）
  * `is_critical BOOLEAN NOT NULL DEFAULT FALSE`（是否属于红线用例）
  * `order_index INT NOT NULL DEFAULT 0`

#### 4.3 `eval.runs` & `eval.case_results`（评测报告与得分流水表）
* **`eval.runs`**：记录单次评测批次（`run_id PK`, `suite_id FK`, `tested_model`, `overall_score`, `pass_rate`, `passed_cases`, `failed_cases`, `is_baseline`, `duration_ms`, `created_at`）。
* **`eval.case_results`**：记录每条用例打分详情（`id PK`, `run_id FK`, `case_id FK`, `actual_output TEXT`, `score NUMERIC(3,2)`, `is_passed BOOLEAN`, `latency_ms INT`, `tokens_used INT`, `judge_comment TEXT`）。

---

### 领域 5：`l4` 知识应用闭环与空间热度（增强反馈机制）

#### 5.1 `l4.chat_feedbacks`（用户点赞/点踩与纠错反馈）
*为问答生成收集真实用户数据，驱动数据飞轮。*
* **主键**：`id BIGSERIAL PK`
* **字段**：
  * `message_id VARCHAR(64) NOT NULL REFERENCES l4.chat_messages(id) ON DELETE CASCADE`
  * `thread_id VARCHAR(64) NOT NULL REFERENCES l4.chat_threads(id) ON DELETE CASCADE`
  * `user_id VARCHAR(128) NOT NULL`
  * `rating VARCHAR(16) NOT NULL`（thumbs_up / thumbs_down）
  * `feedback_category VARCHAR(32)`（hallucination / citation_error / incomplete / tone）
  * `user_comment TEXT`
  * `human_corrected_text TEXT`（用户手工修正的标准答案，用于构建微调数据集）
  * `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

#### 5.2 `l4.space_stats_daily`（知识库空间健康度与热度日统计）
* **联合主键**：`(space_id, stat_date)`
* **字段**：
  * `space_id VARCHAR(64) NOT NULL REFERENCES l4.spaces(id) ON DELETE CASCADE`
  * `stat_date DATE NOT NULL`
  * `query_count INT NOT NULL DEFAULT 0`
  * `citation_count INT NOT NULL DEFAULT 0`
  * `avg_dense_score NUMERIC(4,3)`
  * `avg_rerank_score NUMERIC(4,3)`
  * `hit_rate NUMERIC(4,3)`

---

## 三、DDL 脚本规约与升级方案

所有新增领域统一按 Flyway 命名规范落入 SQL 迁移管理，由 `scripts/db-migrate.sh` 统一执行：
1. **`auth` & `billing`**：`platform-services/migrations/V3__auth_tenants_and_billing.sql`
2. **`prompt`**：`platform-services/migrations/V4__prompt_templates_registry.sql`
3. **`eval`**：`platform-services/migrations/V5__eval_suites_and_runs.sql`
4. **`l4` 反馈与热度**：`L4-application-knowledge/migrations/V6__chat_feedbacks_and_space_stats.sql`
5. **关系化补全**：`L4-application-knowledge/migrations/V7__relational_boundary_columns.sql`（`l4.task_params` / `l4.task_degradations` 等）
6. **平台侧清理**：`platform-services/migrations/V6__drop_transient_auth_tables.sql`、`V7__drop_unused_outbox_tables.sql`

> 2026-12-29 核对：`auth.oauth2_tokens` / `auth.oauth2_codes` / `platform.idempotency_keys`（V6）与 `platform.outbox` / `platform.dead_letter`（V7）均已删除；短期状态全部下沉 Redis（见 ADR-0004）。
