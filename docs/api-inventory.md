# 全项目 API 清单（api-inventory）

> 规范正文见 [`api-conventions.md`](api-conventions.md)；唯一错误码表见 [`api-error-codes.md`](api-error-codes.md)。
> 本文只列**网关外部路由、协议豁免、Nacos dataId 与配置分层边界**，不重复规范条款。
> 业务运行配置由 Nacos 下发；密钥/引导信息走 env/.env；standalone 兜底与 L2 MCP 静态清单见 §2 例外表。

## 1. 网关外部路由

| 路径前缀 | 目标（Nacos 服务名） | 契约类型 | 包络 | 鉴权 |
|---|---|---|---|---|
| `/auth/**`、`/oauth2/**`、`/userinfo`、`/.well-known/**` | `auth-service` | 平台统一 | ✅ | 网关白名单（登录/refresh/OIDC） |
| `/api/audit/**`、`/api/platform/**` | `audit-service` | 平台统一 | ✅ | 网关 JWT + RBAC |
| `/api/traces/**` | `trace-service` | 平台统一 | ✅ | 网关 JWT + RBAC |
| `/api/storage/**` | `storage-service` | 平台统一 | ✅ | 网关 JWT + 对象级租户 |
| `/api/ops/**` | `ops`（Nacos `gateway.yaml` `ops-uri`） | 平台统一 | ✅ | 网关 JWT + admin |
| `/api/l1/admin/**` | `l1-gateway` | 平台统一 | ✅ | 网关注入 L1 管理令牌 |
| `/api/l0/**` | `l0-inference`（按需注册） | 平台统一 | ✅ | 网关 JWT |
| `/api/l2/**`、`/api/l3/**`、`/api/l4/**`、`/api/l5/**` | 各层服务名 | 平台统一 | ✅ | 网关 JWT |
| `/v1/**`、`/api/l1/v1/*`（5 条 OpenAI 路径）、`/api/l0/v1/*` | `l1-gateway` / `l0-inference` | 协议兼容 | ❌ | 网关白名单 + L1 `sk-aic-*` 层内鉴权 |

- 协议兼容豁免的「服务 + 路径」清单以 `deploy/nacos/configs.yml` 的 `gateway.yaml` 为唯一真相源，
  前端 `admin/src/shared/api/client.ts` 与 `GatewayContract.java` 与其保持一致；契约测试校验同源。
- 外部 OpenAPI 真相源：`docs/openapi/gateway.json`；各层原生 OpenAPI（`docs/openapi/{l1..l5,platform-services}.json`）仅供内部参考。

## 2. 配置分层与 Nacos dataId 清单

### 2.1 三层配置职责（单一口径）

| 层 | 唯一来源 | 内容 | 不进此层的项 |
|---|---|---|---|
| 业务运行配置 | **Nacos**（`deploy/nacos/configs.yml` → `import.sh`） | 服务地址/服务发现名、后端开关、模型/检索/超时/限流/CORS、Trace/Storage/Audit 地址与保留期、Python/Java 共享数据库 URL、Redis/RabbitMQ URL、ops 代理地址、网关协议豁免/幂等开关 | 密钥明文、部署外部可达地址、MCP 静态清单 |
| 密钥与部署引导 | **env / 根 `.env`**（`scripts/load-env.sh` 加载；默认值见 `docker-compose*.yml` 与 `scripts/dev-up.sh`） | 数据库/Redis/RabbitMQ/SeaweedFS 密码与密钥、Nacos 地址/账号/token、`AICODING_JWT_SECRET`、`AICODING_L1_ADMIN_TOKEN`、`AICODING_AUTH_ISSUER`（外部可达入口）、`AICODING_TRACE_DIR`、`ADMIN_PORT`/`GRAFANA_ADMIN_*` 等部署参数 | 业务开关、内部服务 URL、模型参数 |
| standalone 兜底 / 静态声明 | 层 TOML / `agent.toml`（仅无 Nacos 时生效） | 单测与独立运行本地默认；**L2 MCP Server 声明清单唯一来源为 `L2-agent-runtime/agent.toml`**（命令/参数/挂载/沙箱开关，部署期静态文件） | 微服务运行时的地址/开关 |
| L0 推理引擎 | CLI 参数 / 本地环境（不接 Nacos） | 模型路径、监听地址等启动参数 | 平台业务配置 |

### 2.2 首次运行初始化数据（仅首次，幂等）

首次运行（空表）时自动写入，后续启动/初始化不会覆盖：

| 数据 | 写入时机 | 来源 |
|---|---|---|
| 默认租户、基础权限点、admin 角色权限、租户钱包、Prompt 模板、评测套件 | Flyway 迁移首次执行（`platform-services/migrations/V3–V5`） | 迁移 SQL |
| 初始管理员用户/角色/租户成员 | `auth-service` 启动时 `auth.users` 为空 → `InitialDataInitializer` | Nacos `auth.yaml` `initial-admin.*`（env `AICODING_INIT_ADMIN_USER/PASSWORD/TENANT`） |
| L1 初始 API Key | `l1-gateway` 启动时 `l1.api_keys` 为空 → `ensure_initial_key` | Nacos `l1.yaml` `initial-key`（env `AICODING_GATEWAY_KEY`） |
| L1 初始 L0 后端（dev-local/standalone） | `scripts/up.sh` 检测 `l1.backends` 为空时写入 | Nacos `l4-app` 模型配置 / standalone 本地默认 |
| Nacos 配置 | 每次 `import.sh` 幂等覆盖（配置清单见下） | `deploy/nacos/configs.yml` |

### 2.3 Nacos dataId 清单

| dataId | 归属 | 内容 |
|---|---|---|
| `common.yaml` | 平台公共 | `aicoding.database.url/async-url`、`aicoding.redis.url`、`aicoding.rabbitmq.url/exchange`、Trace/Storage/Audit 后端开关与地址（含 trace-ingest/query-url） |
| `gateway.yaml` | `api-gateway` | 协议豁免、JWT、网关限流/CORS、归一化/幂等、`ops-uri`（路由唯一来源为 `GatewayNormalizationConfig` 编程式 RouteLocator） |
| `auth.yaml` | `auth-service` | issuer、jwt-secret、access/refresh TTL、bcrypt strength、`initial-admin`（首次运行管理员，凭据 placeholder 引 env） |
| `trace.yaml` / `storage.yaml` / `audit.yaml` | 平台横切服务 | Trace/Audit 保留期（含每日定时清理）、S3 endpoint/bucket/public-endpoint（凭据 placeholder 引 env） |
| `l1.yaml` … `l5.yaml` | 各层 | 层作用域运行配置（模型网关/Agent/工作流/知识空间/评测端点、schema、超时等；`l1.yaml` 含首次运行 `initial-key`） |

- dev-local 与 compose 使用同一份 `deploy/nacos/configs.yml`；`import.sh --local` 仅做容器名 → 宿主机端点替换，不改变配置键。
- 禁止硬编码内部地址、静态令牌与业务开关；仅 Nacos 引导信息、密钥 env、standalone 兜底与 L2 MCP 静态清单为例外。

## 3. 版本与弃用

统一主版本 `v1`；破坏性变更升 `v2` 并保留旧版至少一个弃用周期；弃用期接口由网关注入 `Deprecation` / `Sunset`（头已在 CORS 暴露，尚无接口进入弃用期），
破坏性字段变更由 `scripts/check-api-contracts.py --base <旧快照>` 在 CI 拦截。
