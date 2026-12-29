# 测试架构与运行方式

> 适用范围：全栈（L0–L5 + Java 平台服务 + admin 前端 + OpenAPI 契约门禁）。
> 存储/中间件已统一到 PostgreSQL + pgvector、Redis、RabbitMQ；各层测试不再使用 SQLite 内存库或本地 `.db` 文件。
> 平台鉴权与入参/出参规范化由 `api-gateway` 承担，各层测试按其原生契约执行（见 [`api-conventions.md`](api-conventions.md)）。

## 1. 分层测试金字塔

| 层级 | 目标 | 依赖 | 示例 |
|---|---|---|---|
| 单元测试（`unit`） | 纯逻辑、协议解析、配置校验、状态机/表达式/预算计算 | 无外部服务 | L1 `test_config`/`test_openai_compat`、L3 `test_parser`/`test_expression`、L4 纯 diff/verifier |
| 集成测试（`integration`） | 真实 PostgreSQL/schema 迁移、Redis Lua 限流、pgvector 检索、Store/API 边界 | Docker 基础设施 | L1 `test_store`/`test_ratelimit`/`test_api`、L2 `test_store`/`test_runner`、L3 `test_store`/`test_api`、L4 `test_store`/`test_spaces` |
| 端到端测试（`e2e`） | CLI/HTTP 串联、断点恢复、应用三 Profile、与 L0 联调 | 基础设施 + 对应服务（部分自动 skip） | L1 `test_integration_l0`、L2 `test_e2e_cli`/`test_sandbox`、L3 `test_e2e_integration`、L4 `test_e2e_profiles` |

## 2. 测试目录统一结构

各层 `tests/` 目录统一按「分层 + 公共支撑」组织，避免所有测试文件平铺在根目录：

```text
tests/
├── __init__.py
├── conftest.py          # 公共夹具（测试 schema、TRUNCATE、配置、Trace、替身工厂）
├── stubs/ 或 fakes.py   # 外部依赖替身（LLM/MCP/网关/沙箱/编排器）
├── helpers/             # 测试辅助脚本（如 L3 崩溃恢复 worker）
├── unit/                # 纯配置/协议/算法/状态机等无外部依赖测试
├── integration/         # PostgreSQL/pgvector/Redis + 组件/API/CLI 集成测试
└── e2e/                 # 跨层链路、真实子进程/真实服务联调测试
```

- pytest 从 `tests/` 递归收集，测试文件名在同一层内保持唯一；
- 测试移动目录后，文件定位仓库根统一使用 `Path(__file__).resolve().parents[2]`；
- 各层详细目录树与文件职责见本页末尾的「各层测试设计文档」。

## 3. 测试隔离设计

- **独立测试 schema**：每层测试固定使用 `l1_test` / `l2_test` / `l3_test` / `l4_test`，与业务 schema
  `l1`–`l4` 完全隔离；session 启动时按该层 `migrations/V*__*.sql` 的同一份 Flyway DDL 重建，
  session 结束后 `DROP SCHEMA ... CASCADE`。
- **逐测试清理**：autouse fixture 在每个测试前后 `TRUNCATE ... RESTART IDENTITY CASCADE`；
  L1 额外清空 Redis 测试库 `db15`。
- **连接生命周期**：
  - L1 使用 psycopg 连接池并跟踪实例，测试结束关闭；
  - L2/L3 使用 asyncpg 连接池，fixture/用例显式 `close()`；
  - L4 SQLAlchemy Async 每用例独立 `Database`，测试内 `close()`/`dispose()`。
- **配置隔离**：各层 `.env` 只作为本地兜底默认值；测试通过环境变量 / 显式 `Settings`/TOML
  覆盖到测试库。进程环境变量优先级最高，TOML 覆盖 `.env`。
- **外部依赖策略**：
  - Docker 不可用时沙箱测试自动 skip（沿用 `requires_docker`）；
  - L0 不可用时 L1 联调测试自动 skip；
  - RabbitMQ 在 L3/L4 单元/集成测试中默认关闭（`mq_url=None`），生产启动由 `.env` 或环境变量开启。

## 4. 运行方式

```bash
./scripts/test-all.sh                 # 启动基础设施（含全部中间件）+ Flyway，依次跑 L0–L5 + Java + admin + 契约门禁
AICODING_SMOKE_INFRA=local ./scripts/test-all.sh   # 追加基础设施功能级验收（需应用栈已启动）
./scripts/smoke-infra.sh compose|local             # 单项运行基础设施功能级验收
./scripts/test-all.sh -m unit         # 只跑标记为 unit 的测试（透传 pytest 参数）
cd L5-eval-flywheel && .venv/bin/python -m pytest -q
mvn -f platform-services/pom.xml test
(cd admin && npm run test && npm run build)
(cd admin && node tests/e2e/run.mjs --auth --strict)   # 全页面遍历（需全栈已启动 + 前端 :8080）
(cd admin && node tests/e2e/run-calls.mjs)             # 前端接口全量调用审计（输出 reports/frontend-call-matrix.*）
python3 scripts/check-api-contracts.py
```

环境变量：
- `AICODING_TEST_POSTGRES_URL`：测试 PostgreSQL（默认 `postgresql://aicoding:aicoding@127.0.0.1:55432/aicoding`）
- `AICODING_TEST_REDIS_URL`：L1 测试 Redis（默认 `redis://:${REDIS_PASSWORD:-aicoding-redis}@127.0.0.1:6379/15`，Redis 已启用密码与 volatile-ttl）

## 5. 各层测试入口与夹具

| 层 | 主要夹具/工厂 | 测试目录 |
|---|---|---|
| L0 | 无 DB；模块级真实模型/基线夹具；`tests/unit` + `tests/integration` | `L0-inference-engine/tests/` |
| L1 | `tests/conftest.py: store`（PG）、`TEST_REDIS_URL`、`tests/stubs.py: make_store/make_router` | `L1-model-gateway/tests/` |
| L2 | `tests/conftest.py: store / config_file / trace_writer`，`TEST_DB_URL`/`TEST_SCHEMA` | `L2-agent-runtime/tests/` |
| L3 | `tests/conftest.py: store / make_test_store / test_settings`，`tests/helpers/_crash_worker.py` | `L3-workflow-orchestration/tests/` |
| L4 | `tests/conftest.py: create_test_database()`，`tests/fakes.py` 假 LLM/编排/沙箱 | `L4-application-knowledge/tests/` |
| L5 | `tests/conftest.py` 环境/配置单例隔离；`helpers` 无；临时目录文件存储 | `L5-eval-flywheel/tests/` |

## 6. 各层测试设计文档

- L0：[`L0-inference-engine/docs/explanation/testing-architecture.md`](../L0-inference-engine/docs/explanation/testing-architecture.md)
- L1：[`L1-model-gateway/docs/explanation/testing-architecture.md`](../L1-model-gateway/docs/explanation/testing-architecture.md)
- L2：[`L2-agent-runtime/docs/explanation/testing-architecture.md`](../L2-agent-runtime/docs/explanation/testing-architecture.md)
- L3：[`L3-workflow-orchestration/docs/explanation/testing-architecture.md`](../L3-workflow-orchestration/docs/explanation/testing-architecture.md)
- L4：[`L4-application-knowledge/docs/explanation/testing-architecture.md`](../L4-application-knowledge/docs/explanation/testing-architecture.md)
- L5：[`L5-eval-flywheel/docs/explanation/testing-architecture.md`](../L5-eval-flywheel/docs/explanation/testing-architecture.md)
