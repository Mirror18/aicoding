# 全项目 API 清单（api-inventory）

> 规范正文见 [`api-conventions.md`](api-conventions.md)；唯一错误码表见 [`api-error-codes.md`](api-error-codes.md)。
> 本文只列**网关外部路由、协议豁免与 Nacos dataId**，不重复规范条款。
> 地址、端口、凭据与目标服务名由 Nacos（`common.yaml` + `<service>.yaml`）下发，不列硬编码。

## 1. 网关外部路由

| 路径前缀 | 目标（Nacos 服务名） | 契约类型 | 包络 | 鉴权 |
|---|---|---|---|---|
| `/auth/**`、`/oauth2/**`、`/userinfo`、`/.well-known/**` | `auth-service` | 平台统一 | ✅ | 网关白名单（登录/refresh/OIDC） |
| `/api/audit/**`、`/api/platform/**` | `audit-service` | 平台统一 | ✅ | 网关 JWT + RBAC |
| `/api/traces/**` | `trace-service` | 平台统一 | ✅ | 网关 JWT + RBAC |
| `/api/storage/**` | `storage-service` | 平台统一 | ✅ | 网关 JWT + 对象级租户 |
| `/api/ops/**` | `ops`（Nacos 配置） | 平台统一 | ✅ | 网关 JWT + admin |
| `/api/l1/admin/**` | `l1-gateway` | 平台统一 | ✅ | 网关注入 L1 管理令牌 |
| `/api/l0/**` | `l0-inference`（按需注册） | 平台统一 | ✅ | 网关 JWT |
| `/api/l2/**`、`/api/l3/**`、`/api/l4/**`、`/api/l5/**` | 各层服务名 | 平台统一 | ✅ | 网关 JWT |
| `/v1/**`、`/api/l1/v1/*`（5 条 OpenAI 路径）、`/api/l0/v1/*` | `l1-gateway` / `l0-inference` | 协议兼容 | ❌ | 网关白名单 + L1 `sk-aic-*` 层内鉴权 |

- 协议兼容豁免的「服务 + 路径」清单以 `deploy/nacos/configs.yml` 的 `gateway.yaml` 为唯一真相源，
  前端 `admin/src/shared/api/client.ts` 与 `GatewayContract.java` 与其保持一致；契约测试校验同源。
- 外部 OpenAPI 真相源：`docs/openapi/gateway.json`；各层原生 OpenAPI（`docs/openapi/{l1..l5,platform-services}.json`）仅供内部参考。

## 2. Nacos 配置清单（唯一配置真相源）

| dataId | 归属 | 内容 |
|---|---|---|
| `common.yaml` | 平台公共 | Redis/RabbitMQ 连接、Trace/Storage/Audit 后端开关与地址（含 trace-ingest/query-url） |
| `gateway.yaml` | `api-gateway` | 协议豁免、JWT、网关限流/CORS、归一化与幂等开关（路由唯一来源为 `GatewayNormalizationConfig` 编程式 RouteLocator） |
| `auth.yaml` | `auth-service` | issuer、jwt-secret、access/refresh TTL、bcrypt strength |
| `trace.yaml` / `storage.yaml` / `audit.yaml` | 平台横切服务 | Trace/Audit 保留期（含每日定时清理）、S3 endpoint/bucket/凭据/public-endpoint |
| `l1.yaml` … `l5.yaml` | 各层 | 层作用域运行配置（模型网关/Agent/工作流/知识空间/评测端点与超时等） |

禁止硬编码内部地址、静态令牌与后端配置；仅 Nacos 入口本身与独立运行模式允许本地默认值。

## 3. 版本与弃用

统一主版本 `v1`；破坏性变更升 `v2` 并保留旧版至少一个弃用周期；弃用响应由网关注入 `Deprecation` / `Sunset`，
破坏性字段变更由 `scripts/check-api-contracts.py --base <旧快照>` 在 CI 拦截。
