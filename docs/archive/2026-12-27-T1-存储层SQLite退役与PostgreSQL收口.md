> **历史归档（不作为现行口径）**：本文件为已完成阶段的过程记录，仅作演进追溯；现行口径见 [`docs/README.md`](../README.md) 与 [`docs/api-conventions.md`](../api-conventions.md)。

# 任务 1 报告：SQLite 彻底退役，统一收口至 PostgreSQL

> 日期：2026-12-27
> 对应计划：[`docs/archive/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md`](../archive/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md) §3.1

## 1. 做了什么

### 1.1 现状盘点（先确认再动手）

- 逐层扫描代码、配置、脚本与临时文件：`L0`–`L5` 的 `*.py / *.toml / *.sh` 中**已不存在 `import sqlite3`**，
  `L1-model-gateway/gateway/store/sqlite.py`、`L2-agent-runtime/agent_runtime/store/sqlite.py` 早已在前期
  PostgreSQL 迁移中删除；仓库内也不存在 `*.sqlite` / `*.db` 数据文件。
- L1/L2/L3 使用 `psycopg3`（L1 同步连接池）或 `asyncpg`（L2/L3 异步连接池），L4 使用 SQLAlchemy 2.0 Async + `asyncpg`，
  各自 schema（`l1`–`l4`）均由 Flyway 的 `migrations/V1__init_schema.sql` 管理。
- 残留问题集中在三处：
  1. 各层只认层专属变量 `AICODING_L{1..4}_DATABASE_URL`，未统一支持 `AICODING_DATABASE_URL`；
  2. L2 代码 docstring、L1–L4 架构/配置/快速上手文档仍在描述 SQLite（`data/gateway.db` / `data/agent.db` 等）；
  3. L4 的 `database_url` 校验只接受 `postgresql+asyncpg://`，统一变量 `AICODING_DATABASE_URL`（常见形态 `postgresql://`）会校验失败。

### 1.2 代码改动

| 层 | 改动 |
|---|---|
| L1 | `gateway/config.py` 环境变量覆盖：`AICODING_L1_DATABASE_URL` 优先，缺失时回落 `AICODING_DATABASE_URL`；`gateway/store/postgres.py` `Store.__init__` 同样支持统一变量兜底 |
| L2 | `agent_runtime/config.py` `_apply_env_overrides` 增加 `AICODING_DATABASE_URL`（保证层专属变量优先）；`store/postgres.py` `Store.__init__` 支持统一变量；清理 `runner.py`/`cli.py`/`api/runs.py`/`loop.py` 中 SQLite 字样 docstring |
| L3 | `workflow_engine/config.py` 兼容 `AICODING_DATABASE_URL`（优先于旧 `DATABASE_URL`）；`store/base.py` 抽象接口说明更新为 PostgreSQL 单一实现 |
| L4 | `app_server/config.py` 环境变量链改为 `AICODING_L4_DATABASE_URL` → `AICODING_DATABASE_URL` → `DATABASE_URL`；`database_url` 校验器把 `postgresql://` / `postgres://` 规整为 `postgresql+asyncpg://`；`core/store/db.py` `Database` 同样支持统一变量 |

### 1.3 文档清理

更新各层**当前态**文档中的 SQLite 描述（历史 `phase-reports/`、`findings.md`、`task_plan.md`、`progress.md` 保留为历史记录不改写）：

- L1：`ARCHITECTURE.md`、`CONVENTIONS.md`、`README.md`、`docs/reference/config.md`、`docs/tutorials/quickstart.md`
- L2：`ARCHITECTURE.md`、`CONVENTIONS.md`、`README.md`、`BOUNDARY.md`、`docs/reference/config.md`、`docs/tutorials/quickstart.md`
- L3：`ARCHITECTURE.md`、`CONVENTIONS.md`、`README.md`
- L4：`ARCHITECTURE.md`、`README.md`、`docs/README.md`、`docs/tutorials/quickstart-local.md`、`tests/conftest.py` docstring

## 2. 遇到的问题与解决

| # | 问题 | 解决 |
|---|---|---|
| 1 | 计划要求「全系统统一 `asyncpg`」，但 L1 现有实现是 `psycopg3` 同步连接池（已在 `docs/reference/database-schema.md` 固化） | 保留现有 `psycopg3` 实现避免无收益的大规模重写；L2/L3/L4 继续使用 `asyncpg`。在报告与文档中明确实际驱动选型，接口/数据模型与 Flyway 迁移保持完全一致 |
| 2 | 计划提到表名 `l1.usage_logs`，而 Flyway `V1__init_schema.sql` 实际表名是 `l1.usage` | 以 Flyway 迁移脚本为唯一真相源，不改表名；文档与 store 查询保持 `usage` |
| 3 | L4 校验器拒绝 `postgresql://` 形态的 `AICODING_DATABASE_URL` | 在 `Settings._check_database_url` 中把同步驱动前缀规整为 `postgresql+asyncpg://`，`Database` 侧也同步兜底 |
| 4 | L2 环境变量映射表中层专属变量与统一变量同时存在时可能互相覆盖 | 在 `_apply_env_overrides` 中显式短路：`AICODING_L2_DATABASE_URL` 非空时忽略 `AICODING_DATABASE_URL` |
| 5 | 各层测试使用独立 PG 测试 schema（`l1_test` 等），文档里「临时 SQLite 夹具」描述已失真 | 同步更新 `CONVENTIONS.md` 测试说明为 PostgreSQL 测试 schema + Redis 测试库 |

## 3. 验证

```bash
cd L1-model-gateway && .venv/bin/python -m pytest tests/unit/test_config.py -q   # 11 passed
cd L2-agent-runtime && .venv/bin/python -m pytest tests/unit/test_config.py -q   # 23 passed
cd L3-workflow-orchestration && .venv/bin/python -m pytest tests/unit/test_config.py -q  # 10 passed
cd L4-application-knowledge && .venv/bin/python -m pytest tests/unit/test_config.py -q   # 4 passed
grep -rn "sqlite" --include='*.py' --include='*.toml' --include='*.sh' L0-inference-engine L1-model-gateway L2-agent-runtime L3-workflow-orchestration L4-application-knowledge L5-eval-flywheel scripts --exclude-dir=.venv
# 仅剩 L4 tests/unit/test_config.py 中一条“拒绝 sqlite URL”的负向断言
```

## 4. 遗留说明

- `L4-application-knowledge/data/` 为空目录，无遗留 SQLite 文件；`*.db` / `*.sqlite` 全仓库无命中。
- 统一变量优先级：层专属 `AICODING_L{n}_DATABASE_URL` > `AICODING_DATABASE_URL` > `DATABASE_URL` > 内置默认。
- L1 仍为 `psycopg3` 同步连接池（非 `asyncpg`），作为实现层取舍记录在案。
