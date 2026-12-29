# scripts 索引

> 口径与配置分层见 [`../docs/api-conventions.md`](../docs/api-conventions.md) §6 与 [`../docs/api-inventory.md`](../docs/api-inventory.md) §2；
> 测试策略见 [`../docs/testing.md`](../docs/testing.md)。本文件只做**脚本用途索引**，不复述规范条款。

## 一、启动与停止（三种运行形态）

| 脚本 | 形态 | 说明 |
|---|---|---|
| `dev-up.sh` | **dev-local（推荐）** | 全部中间件 Docker + 迁移 + Nacos(`aicoding-local`) + 本地 Java 5 + L0–L5 + ops；业务配置全走 Nacos，Trace 写 PG |
| `compose-up.sh` / `compose-down.sh` | **compose（全容器）** | 基础设施 + 应用容器 + Nacos 注册 + 内置 `smoke-infra compose` |
| `start-all.sh` | **standalone（独立栈）** | 调 `up.sh` 起 L0–L5 + ops，再起 admin vite(:8080)；不接平台横切，Trace 默认 JSONL |
| `up.sh` / `down.sh` | 基础 | 拉起 / 停止 L0–L5 + ops（`down.sh --all` 额外停共享基础设施容器） |
| `infra-up.sh` | 基础设施 | `[--compose] [--minimal]`：中间件 + 健康等待 + 迁移 + Nacos 配置导入 |
| `load-env.sh` | 公共 | 由其它脚本 `source`：加载根 `.env`（仅填充未显式设置的环境变量） |

## 二、基础设施与运维

| 脚本 | 说明 |
|---|---|
| `db-migrate.sh` | 唯一迁移入口：幂等 bootstrap + Nacos schema/管理员 + Flyway `l1/l2/l3/l4/platform` |
| `postgres-init.sql` | PG 首次初始化：pgvector 扩展、平台 schema、`nacos` 库 |
| `nacos-register.sh` / `nacos-deregister.sh` | 把 Python 业务层实例注册到 / 注销自 Nacos（`--local` 用 127.0.0.1） |
| `gen-prometheus-targets.sh` | 按形态生成 Prometheus file_sd 目标（`compose` / `local`） |
| `pg-backup.sh` | PG 逻辑备份（`pg_dump -Fc` 到 `.run/backups/`） |
| `issue-test-token.sh` | 发放测试 Token（仅 dev/test，供 `smoke.sh` / `start-all.sh` 使用） |
| `l1-import-pi-keys.py` | 从 Pi 本地凭据导入 LLM API Key 到 L1 渠道（本地开发辅助） |

## 三、验收与门禁

| 脚本 | 说明 |
|---|---|
| `smoke-infra.sh [compose\|local]` | 基础设施**功能级**验收（PG/Redis/Nacos/MQ/S3/Loki/Prometheus/Grafana 真联通） |
| `smoke-platform.sh` | 平台侧冒烟：登录 → 网关 → Nacos 注册 → Trace → Storage → Audit |
| `smoke.sh` | 全链路 7 步冒烟（L0→L1→L2→L3→L4→L5 + 同 `trace_id` 串联），读 `.run/env.sh` |
| `smoke-full.sh` | 经网关 + OIDC 登录的旧版全栈冒烟（历史脚本，当前验收以 `smoke-platform.sh` + `smoke.sh` 为准） |
| `test-all.sh` | 全栈测试：L0–L5 pytest + Java Maven + admin 单测/构建 + OpenAPI 契约门禁（`AICODING_SMOKE_INFRA` 可选追加 infra 验收） |
| `check-api-contracts.py` | OpenAPI 契约门禁：字段 lint + breaking-change diff + 包络/错误码规范（真相源 `docs/openapi/`） |

## 四、相关脚本（不在本目录）

| 位置 | 说明 |
|---|---|
| `../deploy/nacos/import.sh` | 导入 `deploy/nacos/configs.yml` 到 Nacos（`--local` 走 `aicoding-local`） |
| `../admin/scripts/dev.sh` / `dev-standalone.sh` | 启动 admin 宿主 / 单层独立控制台 |
| `../admin/scripts/discover.mjs` | 生成 `docs/frontend/` 能力清单与 OpenAPI 快照 |
| `../admin/scripts/check-architecture.mjs` | MCA-Vue3 分层依赖 AST 门禁（`npm run check:arch`） |
| `../admin/scripts/audit-ux.mjs` | 体验治理审计与门禁（`npm run audit:ux[:check]`） |
| `../admin/scripts/capture-screenshots.mjs` | 统一控制台实机截图（`docs/screenshots/`） |
| `../admin/tests/e2e/run.mjs` / `run-calls.mjs` | Playwright 全路由矩阵 / 前端接口全量调用审计（输出 `reports/`） |

## 五、环境变量与运行态产物

- 密钥与部署引导走根 `.env`（`scripts/load-env.sh` 加载；默认值见 `docker-compose*.yml` 与 `dev-up.sh`）；
  业务配置由 Nacos 下发（见 `docs/api-inventory.md` §2）。
- 运行态产物：`.run/logs/`、`.run/pids/`、`.run/env.sh`、`.run/gateway_key`（均被 `.gitignore` 忽略）；
  `reports/` 为审计快照（可重新生成）。
