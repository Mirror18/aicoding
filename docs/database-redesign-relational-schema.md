# aicoding 数据库重构设计规范：由原型态 JSONB 走向规范化关系模型

> **生效日期**：2026-12-28  
> **设计目标**：针对前期敏捷原型开发中过度依赖 `JSONB` 的技术债进行彻底重构。除消息总线未反序列化信封外，全面移除业务核心领域的 `JSONB` 字段，建立满足第三范式（3NF）、具备强类型约束、外键引用与高阶索引的生产级关系型数据架构。

---

## 一、架构重构核心动因与原则

### 1. 为什么必须移除绝大多数 JSONB？
在前期单机原型和快速迭代阶段，`JSONB` 提供了无需修改 Schema 即可增删字段的灵活性。但在系统转型为微服务架构、走向高并发与高稳定性阶段后，`JSONB` 暴露出严重弊端：
1. **类型安全性与完整性丧失**：数据库无法对 JSONB 内部键名、数据类型、非空性施加 CHECK / NOT NULL 约束，脏数据极易在跨服务传递时扩散；
2. **关系模型破坏（第一范式破坏）**：如会话关联的空间列表以 JSON 数组（`["space-1", "space-2"]`）存储，违背了关系数据库的原子性，无法建立外键级联删除，无法通过标准 JOIN 反查引用；
3. **性能衰减与索引膨胀**：JSONB 字段更新必须整行读写（PostgreSQL MVCC 会产生全行死元组），高频小改动导致表膨胀加剧；GIN 索引体积比 B-Tree 大数倍且写入吞吐显著下降；
4. **统计与治理困难**：无法用标准 SQL 聚合函数（如 `COUNT / GROUP BY / SUM`）直观分析字段，破坏报表与 BI 指标建设。

### 2. 重构设计三大原则
* **原则一（平铺化，Flattening）**：对于具有固定业务语义的单实体扩展属性（如知识空间检索参数、文档切片元数据、任务输入参数），全部平铺为独立实体列并施加强类型约束。
* **原则二（关系化，Normalization）**：对于包含一对多、多对多集合关系的 JSON 数组/键值字典（如后端支持的模型列表、会话关联的空间、工作流节点与连线），一律拆分为独立实体关系子表，由复合主键与外键关联。
* **原则三（最小特权，Minimal Boundary）**：系统内仅允许消息队列事件总线（Transactional Outbox / Dead Letter）作为异步信封保留通用负载字段，其余领域彻底清零弱类型 JSONB。

---

## 二、JSONB 移除全景对照表（全库 25 处字段重构方案）

| 序号 | 所在 Schema | 所在表 | 原 JSONB 字段 | 重构方式 | 重构后常规关系模型与字段 |
|---|---|---|---|---|---|
| 1 | `l1` | `backends` | `models` | 拆分子表 | **新建 `l1.backend_models` 表**（`backend_name`, `model_name`, `model_type`, `context_window` 等） |
| 2 | `l1` | `backends` | `model_map` | 融入子表 | 融入 `l1.backend_models` 表的 `alias_name` 别名列与映射索引 |
| 3 | `l1` | `backends` | `model_types` | 融入子表 | 融入 `l1.backend_models` 表的 `model_type` 列（`chat/embedding/rerank`） |
| 4 | `l1` | `backends` | `extra_headers` | 拆分子表 | **新建 `l1.backend_headers` 表**（`backend_name`, `header_name`, `header_value`） |
| 5 | `l4` | `spaces` | `config` | 平铺强类型列 | 平铺为 `embedding_model`, `embedding_dim`, `rerank_enabled`, `rerank_model`, `retrieval_top_k`, `chunk_size`, `chunk_overlap`, `dense_weight`, `bm25_weight` 等列 |
| 6 | `l4` | `source_artifacts` | `metadata` | 平铺强类型列 | 平铺为 `mime_type`, `source_url`, `author`, `char_count` 列 |
| 7 | `l4` | `chunks` | `metadata` | 平铺强类型列 | 平铺为 `section_title`, `chunk_strategy`, `prev_chunk_id`, `next_chunk_id` 列 |
| 8 | `l4` | `chat_threads` | `selected_space_ids` | 拆分多对多表 | **新建 `l4.chat_thread_spaces` 关联表**（`(thread_id, space_id)` 复合主键 + 级联外键） |
| 9 | `l4` | `tasks` | `input_params` | 平铺强类型列 | 平铺为 `query`, `target_space_id`, `task_mode`, `max_depth` 列 |
| 10 | `l4` | `tasks` | `degraded` | 平铺强类型列 | 平铺为 `is_degraded`, `degraded_reason`, `degraded_at` 列 |
| 11 | `l4` | `task_citations` | `entailment` | 平铺强类型列 | 平铺为 `entailment_score`, `verifier_model`, `entailment_label` 列 |
| 12 | `l4` | `task_steps` | `input_payload` | 结构化拆解 | 提取主要目标字段 `action_target VARCHAR(256)`，参数存入结构化键值子表 |
| 13 | `l4` | `task_steps` | `output_payload` | 结构化拆解 | 提取 `action_result TEXT`，结构化输出存入 **`l4.task_step_arguments`** 子表 |
| 14 | `l3` | `workflows` | `spec_json` | 关系化拆表 | **新建 `l3.workflow_nodes`**（步骤定义）与 **`l3.workflow_edges`**（图分支边）关系表 |
| 15 | `l3` | `workflow_runs` | `spec_json` | 移除重复 | 执行实例通过 `workflow_id + version` 外键关联模型定义，移除冗余快照 |
| 16 | `l3` | `workflow_runs` | `context_json` | 拆分子表 | **新建 `l3.workflow_run_variables` 表**（`run_id`, `var_key`, `var_type`, `var_value`） |
| 17 | `l3` | `step_runs` | `input_json` | 平铺/拆子表 | 提取执行入参摘要为常规列，多变量入 `l3.workflow_run_variables` |
| 18 | `l3` | `step_runs` | `output_json` | 平铺文本列 | 平铺为 `output_text TEXT`，结构化结果入变量表 |
| 19 | `l3` | `approvals` | `payload_json` | 平铺强类型列 | 平铺为 `action_code VARCHAR(64)`, `target_resource VARCHAR(256)`, `reason TEXT` |
| 20 | `l3` | `schedules` | `input_json` | 平铺强类型列 | 平铺为 `target_workflow_args TEXT`, `schedule_tag VARCHAR(64)` |
| 21 | `l3` | `idempotency_records` | `output_json` | 平铺强类型列 | 平铺为 `cached_response TEXT` |
| 22 | `traces` | `spans` | `attrs` | 拆分子表 | **新建 `traces.span_attributes` 表**（`(trace_id, span_id, attr_key)` 复合主键） |
| 23 | `audit` | `logs` | `detail` | 平铺强类型列 | 平铺为 `client_ip`, `user_agent`, `http_method`, `request_path`, `entity_id`, `old_value`, `new_value` |
| 24 | `platform` | `outbox` | `payload` | 规范化改造 | 规范化为强类型信封：`event_id UUID`, `source_service VARCHAR(64)`, `schema_ver VARCHAR(16)`, `event_data TEXT` |
| 25 | `platform` | `dead_letter` | `payload` | 规范化改造 | 同上，规整为标准死信信封字段 |

---

## 三、重构后的新实体关系拓扑设计（DDL 规范）

### 1. L1 模型网关关系化设计（移除 4 个 JSONB）

```sql
-- 1.1 改造主表：移除 models, model_map, model_types, extra_headers
ALTER TABLE l1.backends 
  DROP COLUMN IF EXISTS models,
  DROP COLUMN IF EXISTS model_map,
  DROP COLUMN IF EXISTS model_types,
  DROP COLUMN IF EXISTS extra_headers;

-- 1.2 新建后端模型明细表（支持别名映射与能力类型）
CREATE TABLE IF NOT EXISTS l1.backend_models (
    id BIGSERIAL PRIMARY KEY,
    backend_name TEXT NOT NULL REFERENCES l1.backends(name) ON DELETE CASCADE,
    model_name TEXT NOT NULL,                  -- 上游真实模型名称 (如 qwen-plus-latest)
    alias_name TEXT,                           -- 外部客户端调用映射别名 (如 qwen-plus, gpt-4)
    model_type TEXT NOT NULL DEFAULT 'chat',  -- chat / embedding / rerank / code
    context_window INT NOT NULL DEFAULT 12288,
    max_output_tokens INT NOT NULL DEFAULT 4096,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_backend_model UNIQUE (backend_name, model_name)
);
CREATE INDEX IF NOT EXISTS idx_backend_models_alias ON l1.backend_models(alias_name);
CREATE INDEX IF NOT EXISTS idx_backend_models_type ON l1.backend_models(model_type, is_active);

-- 1.3 新建后端 HTTP 认证与专有请求头表
CREATE TABLE IF NOT EXISTS l1.backend_headers (
    id BIGSERIAL PRIMARY KEY,
    backend_name TEXT NOT NULL REFERENCES l1.backends(name) ON DELETE CASCADE,
    header_name TEXT NOT NULL,
    header_value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_backend_header UNIQUE (backend_name, header_name)
);
```

### 2. L4 知识应用与任务空间设计（移除 7 个 JSONB）

```sql
-- 2.1 知识空间 spaces：平铺配置项
ALTER TABLE l4.spaces 
  DROP COLUMN IF EXISTS config,
  ADD COLUMN IF NOT EXISTS embedding_model VARCHAR(128) NOT NULL DEFAULT 'qwen3-0.6b-embedding',
  ADD COLUMN IF NOT EXISTS embedding_dim INT NOT NULL DEFAULT 1024,
  ADD COLUMN IF NOT EXISTS rerank_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS rerank_model VARCHAR(128) NOT NULL DEFAULT 'qwen3-0.6b-rerank',
  ADD COLUMN IF NOT EXISTS retrieval_top_k INT NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS chunk_size INT NOT NULL DEFAULT 800,
  ADD COLUMN IF NOT EXISTS chunk_overlap INT NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS dense_weight NUMERIC(3,2) NOT NULL DEFAULT 0.50,
  ADD COLUMN IF NOT EXISTS bm25_weight NUMERIC(3,2) NOT NULL DEFAULT 0.50;

-- 2.2 原始实体资产 source_artifacts：平铺元数据
ALTER TABLE l4.source_artifacts 
  DROP COLUMN IF EXISTS metadata,
  ADD COLUMN IF NOT EXISTS mime_type VARCHAR(64) NOT NULL DEFAULT 'text/plain',
  ADD COLUMN IF NOT EXISTS source_url VARCHAR(1024),
  ADD COLUMN IF NOT EXISTS author VARCHAR(128),
  ADD COLUMN IF NOT EXISTS char_count INT NOT NULL DEFAULT 0;

-- 2.3 检索切片 chunks：平铺切片结构元数据
ALTER TABLE l4.chunks 
  DROP COLUMN IF EXISTS metadata,
  ADD COLUMN IF NOT EXISTS section_title VARCHAR(256),
  ADD COLUMN IF NOT EXISTS chunk_strategy VARCHAR(32) NOT NULL DEFAULT 'fixed_size',
  ADD COLUMN IF NOT EXISTS prev_chunk_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS next_chunk_id VARCHAR(64);

-- 2.4 问答会话与知识空间关联表（替代 selected_space_ids JSONB）
ALTER TABLE l4.chat_threads DROP COLUMN IF EXISTS selected_space_ids;

CREATE TABLE IF NOT EXISTS l4.chat_thread_spaces (
    thread_id VARCHAR(64) NOT NULL REFERENCES l4.chat_threads(id) ON DELETE CASCADE,
    space_id VARCHAR(64) NOT NULL REFERENCES l4.spaces(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (thread_id, space_id)
);
CREATE INDEX IF NOT EXISTS idx_thread_spaces_space ON l4.chat_thread_spaces(space_id);

-- 2.5 任务表 tasks：平铺入参及降级参数
ALTER TABLE l4.tasks 
  DROP COLUMN IF EXISTS input_params,
  DROP COLUMN IF EXISTS degraded,
  ADD COLUMN IF NOT EXISTS query TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_space_id VARCHAR(64) REFERENCES l4.spaces(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS task_mode VARCHAR(32) NOT NULL DEFAULT 'research',
  ADD COLUMN IF NOT EXISTS max_depth INT NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS is_degraded BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS degraded_reason VARCHAR(256),
  ADD COLUMN IF NOT EXISTS degraded_at TIMESTAMPTZ;

-- 2.6 证据引用 task_citations：平铺 NLI 蕴含校验
ALTER TABLE l4.task_citations 
  DROP COLUMN IF EXISTS entailment,
  ADD COLUMN IF NOT EXISTS entailment_score NUMERIC(4,3),
  ADD COLUMN IF NOT EXISTS verifier_model VARCHAR(64),
  ADD COLUMN IF NOT EXISTS entailment_label VARCHAR(32);

-- 2.7 任务步骤 task_steps：平铺目标与结果，参数拆解为键值表
ALTER TABLE l4.task_steps 
  DROP COLUMN IF EXISTS input_payload,
  DROP COLUMN IF EXISTS output_payload,
  ADD COLUMN IF NOT EXISTS action_target VARCHAR(256),
  ADD COLUMN IF NOT EXISTS action_result TEXT;

CREATE TABLE IF NOT EXISTS l4.task_step_arguments (
    id BIGSERIAL PRIMARY KEY,
    step_id VARCHAR(64) NOT NULL REFERENCES l4.task_steps(id) ON DELETE CASCADE,
    arg_name VARCHAR(128) NOT NULL,
    arg_type VARCHAR(32) NOT NULL DEFAULT 'string',
    arg_value TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_step_arg UNIQUE (step_id, arg_name)
);
```

### 3. L3 工作流引擎图模型关系化（移除 8 个 JSONB）

```sql
-- 3.1 工作流定义表瘦身
ALTER TABLE l3.workflows DROP COLUMN IF EXISTS spec_json;

-- 3.2 工作流图节点定义表（DAG 步骤定义）
CREATE TABLE IF NOT EXISTS l3.workflow_nodes (
    node_id VARCHAR(64) PRIMARY KEY,
    workflow_id TEXT NOT NULL REFERENCES l3.workflows(id) ON DELETE CASCADE,
    node_name VARCHAR(128) NOT NULL,
    node_type VARCHAR(32) NOT NULL,  -- llm / agent / tool / condition / approval
    model_name VARCHAR(128),
    prompt_template TEXT,
    action_target VARCHAR(256),
    timeout_seconds DOUBLE PRECISION NOT NULL DEFAULT 60.0,
    max_retries INT NOT NULL DEFAULT 3,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_workflow_node_name UNIQUE (workflow_id, node_name)
);
CREATE INDEX IF NOT EXISTS idx_workflow_nodes_wf ON l3.workflow_nodes(workflow_id);

-- 3.3 工作流图分支流转边（DAG 连线拓扑）
CREATE TABLE IF NOT EXISTS l3.workflow_edges (
    edge_id VARCHAR(64) PRIMARY KEY,
    workflow_id TEXT NOT NULL REFERENCES l3.workflows(id) ON DELETE CASCADE,
    source_node_id VARCHAR(64) NOT NULL REFERENCES l3.workflow_nodes(node_id) ON DELETE CASCADE,
    target_node_id VARCHAR(64) NOT NULL REFERENCES l3.workflow_nodes(node_id) ON DELETE CASCADE,
    condition_expr TEXT,             -- 边流转判定条件 (如 status == 'approved')
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workflow_edges_src ON l3.workflow_edges(source_node_id);

-- 3.4 实例运行时上下文变量表（替代 context_json）
ALTER TABLE l3.workflow_runs 
  DROP COLUMN IF EXISTS context_json,
  DROP COLUMN IF EXISTS spec_json;

CREATE TABLE IF NOT EXISTS l3.workflow_run_variables (
    run_id TEXT NOT NULL REFERENCES l3.workflow_runs(run_id) ON DELETE CASCADE,
    var_key VARCHAR(128) NOT NULL,
    var_type VARCHAR(32) NOT NULL DEFAULT 'string',
    var_value TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (run_id, var_key)
);

-- 3.5 步骤运行输出与审批平铺
ALTER TABLE l3.step_runs 
  DROP COLUMN IF EXISTS input_json,
  DROP COLUMN IF EXISTS output_json,
  ADD COLUMN IF NOT EXISTS input_summary TEXT,
  ADD COLUMN IF NOT EXISTS output_summary TEXT;

ALTER TABLE l3.approvals 
  DROP COLUMN IF EXISTS payload_json,
  ADD COLUMN IF NOT EXISTS action_code VARCHAR(64) NOT NULL DEFAULT 'approve',
  ADD COLUMN IF NOT EXISTS target_resource VARCHAR(256),
  ADD COLUMN IF NOT EXISTS reason TEXT;

ALTER TABLE l3.schedules 
  DROP COLUMN IF EXISTS input_json,
  ADD COLUMN IF NOT EXISTS target_workflow_args TEXT,
  ADD COLUMN IF NOT EXISTS schedule_tag VARCHAR(64);

ALTER TABLE l3.idempotency_records 
  DROP COLUMN IF EXISTS output_json,
  ADD COLUMN IF NOT EXISTS cached_response TEXT;
```

### 4. 平台跟踪与审计规范化（移除 2 个 JSONB）

```sql
-- 4.1 Trace Span 键值属性子表（替代 attrs JSONB，支持高基数精准查找）
ALTER TABLE traces.spans DROP COLUMN IF EXISTS attrs;

CREATE TABLE IF NOT EXISTS traces.span_attributes (
    trace_id VARCHAR(64) NOT NULL,
    span_id VARCHAR(64) NOT NULL,
    attr_key VARCHAR(128) NOT NULL,
    attr_value TEXT NOT NULL,
    PRIMARY KEY (trace_id, span_id, attr_key)
);
CREATE INDEX IF NOT EXISTS idx_span_attrs_lookup ON traces.span_attributes(attr_key, attr_value);

-- 4.2 审计日志平铺（替代 detail JSONB）
ALTER TABLE audit.logs 
  DROP COLUMN IF EXISTS detail,
  ADD COLUMN IF NOT EXISTS client_ip VARCHAR(45),
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS http_method VARCHAR(10),
  ADD COLUMN IF NOT EXISTS request_path VARCHAR(512),
  ADD COLUMN IF NOT EXISTS entity_id VARCHAR(128),
  ADD COLUMN IF NOT EXISTS old_value TEXT,
  ADD COLUMN IF NOT EXISTS new_value TEXT;
```

---

## 四、实施与回滚策略

1. **版本化迁移保证**：采用 Flyway 增量版本迁移（例如 `V5__relational_normalization.sql`），禁止直接手工执行不可逆 DDL。
2. **平滑数据回填机制**：
   - 编写迁移脚本时，先 `ADD COLUMN`，使用 `UPDATE ... SET ... = jsonb_extract_path_text(...)` 回填历史数据，然后再 `DROP COLUMN`。
3. **ORM 映射同步重构**：
   - `L4-application-knowledge`：更新 `tables.py` 的 Mapped 列声明与 Relationship 关联。
   - `L1-model-gateway`：更新 `postgres.py` 的 Backend 模型增删查逻辑。
   - `L3-workflow-orchestration`：更新 `workflow_engine/store/postgres.py` 的节点/变量查询。
