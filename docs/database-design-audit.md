# L0–L5 数据库设计与文档架构补齐审计

> **2026-12-27 迁移后现状（以本节为准）**：L1–L4 已全部迁移到**同一个 PostgreSQL 实例**（本地 Docker `pgvector/pgvector:pg17`，
> 端口 `127.0.0.1:55432`）的 `aicoding` 数据库，按层拆分为独立 schema：`l1` / `l2` / `l3` / `l4`，
> 由 **Flyway** 按层迁移（各层 `migrations/`，`./scripts/db-migrate.sh` 自动检测增量）。
> 已移除全部 SQLite 代码、依赖与测试夹具：L1 psycopg3 同步连接池，L2/L3 `asyncpg` 异步（L2 全面异步），
> L4 SQLAlchemy Async；L1 限流/配额状态使用 **Redis**；L3 事件/定时任务与 L4 任务事件使用 **RabbitMQ**；
> L4 向量使用 **pgvector** `vector(256)` + HNSW，替代 JSON 内嵌向量与 Python 余弦计算。
> 基础设施由 `scripts/infra-up.sh` 启动（容器：aicoding-postgres / aicoding-redis / aicoding-rabbitmq）。


> 审查日期：2026-12-27
> 依据：[`plans/2026-12-27-文档架构与数据库设计补齐计划.md`](plans/2026-12-27-文档架构与数据库设计补齐计划.md)
> 范围：L0–L5 各子仓库的代码实现、数据库设计文档与 Diátaxis 文档架构，以及父仓库汇总。

## 一、L0–L5 数据库设计矩阵

| 层 | 是否用 DB | 实现真相源 | 表/存储现状 | 文档位置 | 结论 |
|---|---|---|---|---|---|
| L0 `L0-inference-engine` | **否** | `config.py`、`api/trace.py`、`benchmark/run.py` | KV 池在 GPU 显存（768×16=12288 tokens，≈1376 MiB）；请求表在进程内存；Trace JSONL `$AICODING_TRACE_DIR/trace.jsonl`；benchmark `results.json` | `L0-inference-engine/docs/reference/storage.md` | 无需 DB；已补文件/显存存储说明 |
| L1 `L1-model-gateway` | 是（SQLite WAL） | `gateway/store/sqlite.py:Store.init_schema` | 3 表：`api_keys` / `backends` / `usage`；3 索引 `idx_usage_ts`、`idx_usage_key_ts`、`idx_usage_tenant_ts`；明文 Key 只存 sha256；TOML seed 后 DB 为运行态真相源 | `L1-model-gateway/docs/reference/database-schema.md` | 已补独立 DB 设计文档 |
| L2 `L2-agent-runtime` | 是（SQLite WAL） | `agent_runtime/store/sqlite.py:_SCHEMA` | 3 表：`runs` / `turns` / `tool_calls`；3 索引 `idx_turns_run_id`、`idx_tool_calls_run_id`、`idx_runs_created_at`；外键开启 | `L2-agent-runtime/docs/reference/database-schema.md` | 已补独立 DB 设计文档 |
| L3 `L3-workflow-orchestration` | 是（SQLite + PostgreSQL） | `workflow_engine/store/sqlite.py:SCHEMA`、`postgres.py:SCHEMA_STATEMENTS` | 6 表：`workflows` / `workflow_runs` / `step_runs` / `approvals` / `idempotency_records` / `schedules`；仅 1 索引 `idx_step_runs_run`；`JSONB`/`BOOLEAN` vs `TEXT`/`INTEGER`；Checkpoint 原子事务 + `rowcount==0 → NotFoundError` | `L3-workflow-orchestration/docs/reference/database-schema.md`（原理见 `docs/explanation/persistence.md`） | 已补独立 DB 设计文档，§4 已指向 |
| L4 `L4-application-knowledge` | 是（SQLite WAL + PostgreSQL） | `app_server/core/store/tables.py`（SQLAlchemy 2.0 Async）、`core/spaces/embeddings.py` | 10 表：`spaces` / `source_artifacts` / `chunks` / `evidences` / `tasks` / `task_steps` / `task_citations` / `diff_patches` / `chat_threads` / `chat_messages`；10 索引/约束；本地哈希向量存 `chunks.metadata.embedding`（默认 256 维，`AICODING_EMBEDDING_DIM`）+ BM25 内存计算；`vector_id` 为预留未用字段 | `L4-application-knowledge/docs/reference/database-schema.md` | 已纠偏（原写 Chroma/LanceDB/pgvector、仅 7 表 / ER 缺 chat_threads） |
| L5 `L5-eval-flywheel` | **否** | `eval_flywheel/cli.py`、`reporter/`、`traces/` | 套件 YAML、报告 `report.json`/`report.md`/`failed_cases.json`、基线 `baselines/l2_baseline.json`、`comparison.json`、Trace JSONL `$AICODING_TRACE_DIR/trace.jsonl`（只追加） | `L5-eval-flywheel/docs/reference/storage.md` | 无需 DB；已补文件存储说明 |

**统一结论**：L1–L4 用关系数据库（L1/L2 仅 SQLite，L3/L4 SQLite + PostgreSQL 双驱动/双引擎），
L0/L5 无需数据库；所有层均无迁移框架（幂等 `CREATE TABLE IF NOT EXISTS` 或 `Base.metadata.create_all`），
Trace 统一落 `$AICODING_TRACE_DIR/trace.jsonl`（只追加、各层用 `layer` 区分）。

### L4 纠偏明细

| 不一致点 | 原文档 | 实际实现 | 已修正位置 |
|---|---|---|---|
| 向量存储 | `ARCHITECTURE.md §3.1`、`BOUNDARY.md` 写 Chroma/LanceDB / pgvector | 本地确定性哈希向量（blake2b Hashing Trick，256 维）存 `chunks.metadata.embedding`，BM25 内存计算，无外部向量库 | `ARCHITECTURE.md §3.1`、`BOUNDARY.md` 演进表、`findings.md §2`、`docs/reference/database-schema.md §5.1` |
| 表数量 | `ARCHITECTURE.md §3.3` 只列 7 张表 | `tables.py:ALL_TABLES` 共 10 张（缺 `task_steps` / `chat_threads` / `chat_messages`） | `ARCHITECTURE.md §3.3` 改为摘要并指向 `database-schema.md` 为完整 DDL 真相源；ER 拓扑补 `chat_threads` |
| `chunks.vector_id` | 写「向量库内索引 ID」 | 字段存在但代码未使用（预留） | `ARCHITECTURE.md §3.3`、`database-schema.md` 标注预留未用 |
| 索引与迁移 | 未集中列出；未说明迁移方式 | 10 索引/约束；`Base.metadata.create_all` 幂等建表，无 alembic | `database-schema.md §5.2`、`§5.3` |

## 二、L0–L2 文档架构补齐对照

| 层 | 代码架构文档更新 | 四象限与附加目录 | 关键交付物 |
|---|---|---|---|
| L0 | `ARCHITECTURE.md` 新增「文档架构」节、修正 §5 目录树（去重复 `benchmark/`）、§6 指向 `docs/explanation/tool-call-protocol.md`；`CONVENTIONS.md §3`、`README.md`、`task_plan.md`、`api/app.py` docstring 同步 | `tutorials/quickstart.md`、`how-to/` 3 篇、`reference/{api,cli,config,storage}.md`、`explanation/{paged-kv-and-scheduling,thinking-and-context,tool-call-protocol}.md`（由 `docs/design.md` §1–5/§6/§7 拆分）、`phase-reports/P0–P7` 8 篇、`project_report.md`；`pi-models.json.example` 保持原位 | `docs/README.md` 重写为 Diátaxis 导航 |
| L1 | 新增根 `README.md`（P0–P6 完成、66 项测试、TTFT +7.12ms）；`ARCHITECTURE.md` 新增「文档架构」节与 §5 目录树；`CONVENTIONS.md §3`、`task_plan.md`、`findings.md` 同步 | `docs/design.md`→`explanation/design.md`、`docs/references.md`→`explanation/references.md`、`docs/benchmark.md`→`reference/benchmark.md`；新增 `reference/{api,cli,config,database-schema}.md`、`tutorials/quickstart.md`、`how-to/` 3 篇、`phase-reports/P0–P6`；`docs/config.example.toml` 原位 | `docs/README.md` 重写为 Diátaxis 导航；`docs/project_report.md` 保留 |
| L2 | `README.md` 状态改为 P0–P6 全部完成、文档导航更新；`ARCHITECTURE.md §5` 变更控制补文档架构；`CONVENTIONS.md §3`、`task_plan.md`、`findings.md`、`progress.md`、`docs/project_report.md` 同步 | `design.md`/`references.md`/`agent-loop.md`/`sandbox-threat-model.md`→`explanation/`；`tool-protocol.md`→`reference/`；新增 `reference/{api,cli,config,database-schema,trace}.md`、`tutorials/quickstart.md`、`how-to/` 3 篇、`phase-reports/P0–P6`；`docs/config.example.toml` 原位 | `docs/README.md` 重写为 Diátaxis 导航；`docs/project_report.md` 保留 |

L3/L4/L5 原已具备 Diátaxis 四象限与 `phase-reports/`，本次仅按计划补齐/纠偏数据库与存储设计文档及索引。

## 三、验收记录（2026-12-27）

| 项 | 结果 |
|---|---|
| 相对链接存在性（L0–L5 + 父仓库 docs） | ✅ 0 个坏链 |
| 旧路径残留（`docs/design.md`、`docs/references.md`、`docs/benchmark.md`、`docs/agent-loop.md`、`docs/tool-protocol.md`、`docs/sandbox-threat-model.md`） | ✅ 清零（阶段报告与迁移说明中的「原路径」历史叙述不计为失效引用） |
| `docs/config.example.toml` 路径未破坏 | ✅ L1 `tests/test_config.py` 10 passed；L2 `tests/test_config.py` 22 passed |
| 全量回归 | ✅ L0 56 passed；L1 66 passed；L2 163 passed |
| 各子仓库提交 | ✅ L0 `ea4651d`、L1 `a1ed23e`、L2 `d12aad2`、L3 `61b8d92`、L4 `43760ad`、L5 `5c2e99a` |
| 不 push | ✅ 仅本地提交 |

## 四、遗留说明

- L4 子仓库同期存在前端 `web/` 的并行开发工作，其未提交改动未纳入本次文档提交（仅提交 `ARCHITECTURE.md`、`BOUNDARY.md`、`docs/reference/database-schema.md`、`findings.md`）。
- 各层 Trace 均写入 `$AICODING_TRACE_DIR/trace.jsonl` 且只追加，无自动轮转；长期运行按各层 `database-schema.md` / `storage.md` 的保留建议归档清理。
