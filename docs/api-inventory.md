# 全项目 API 清单（api-inventory）

> 由 [`docs/api-conventions.md`](api-conventions.md) 统一约束 · 更新：2026-12-28
> 外部唯一入口：`api-gateway`；内部各层原生契约见 [`docs/integration.md`](integration.md)，替换入口见 [`docs/layer-replacement-guide.md`](layer-replacement-guide.md)。
> 所有地址、端口、凭据与目标服务名由 Nacos（`common.yaml` + `<service>.yaml`）统一下发，本文件不列硬编码 IP:端口。

## 1. 外部契约矩阵

| 外部消费面 | 契约类型 | 响应形态 | 鉴权 | 规范化位置 |
|---|---|---|---|---|
| 管理后台 / 平台服务调用面（auth/audit/trace/storage/platform/ops 及 L2–L5 管理面） | 平台统一契约 | 网关统一包络 `{"code":0,"message":"ok","data":<T>,"trace_id":"..."}` | 网关 JWT + RBAC + 对象级租户（白名单除外） | `api-gateway` |
| L0/L1 OpenAI 兼容入口（`/v1/chat/completions`、`/v1/models`、`/v1/embeddings`、`/v1/count_tokens`、`/v1/rerank`） | 协议兼容契约 | OpenAI 协议原生，不套管理面包络 | 网关白名单放行；L1 自身 `sk-aic-*` Key 鉴权/限流/配额/计量 | `api-gateway` 透传 + L1 层内契约 |

- 不鉴权接口同样经网关白名单转发，不存在绕过网关直连内部服务的路径。
- 协议兼容豁免按「服务 + 路径」在网关配置中显式声明；admin `client.ts` 与网共享同一清单。

## 2. 外部路径清单（网关路由）

| 类别 | 网关路径前缀 | 目标（Nacos 服务名 / 配置） | 契约类型 | 包络 |
|---|---|---|---|---|
| 认证 | `/auth/**`、`/oauth2/**`、`/userinfo`、`/.well-known/**` | `auth-service` | 平台统一 | ✅ |
| 审计 / 平台统计 | `/api/audit/**`、`/api/platform/**` | `audit-service` | 平台统一 | ✅ |
| Trace | `/api/traces/**` | `trace-service` | 平台统一 | ✅ |
| 对象存储 | `/api/storage/**` | `storage-service` | 平台统一 | ✅ |
| 运维代理 | `/api/ops/**` | `ops`（由 Nacos 配置目标） | 平台统一 | ✅ |
| L0 管理面 | `/api/l0/**` | `l0-inference`（按需注册） | 平台统一 | ✅ |
| L1 管理面 | `/api/l1/admin/**` | `l1-gateway` | 平台统一 | ✅ |
| L1 数据面 | `/api/l1/**` | `l1-gateway` | 协议兼容 | ❌（L1 自身鉴权） |
| OpenAI 兼容入口 | `/v1/**` | `l1-gateway` | 协议兼容 | ❌（L1 自身鉴权） |
| L2 / L3 / L4 / L5 | `/api/l2/**`、`/api/l3/**`、`/api/l4/**`、`/api/l5/**` | 各层服务名 | 平台统一 | ✅（网关归一） |

> 各层的原生端点与 operation 数见对应 OpenAPI（`docs/openapi/{l1,l2,l3,l4,l5,platform-services}.json`），本表不重复罗列。

## 3. 统一横切能力（网关实现）

- 入参：必填/类型/长度/范围/枚举/时间/文件大小与路径穿越校验，非法值 400 `INVALID_ARGUMENT`。
- 出参：§1.1 包络与 §1.2 分页（`items`/`total`/`limit`/`cursor`/`has_more`）。
- 错误：非零整数 `code` + `error.code` 字符串，见 [`docs/api-error-codes.md`](api-error-codes.md)。
- 鉴权：网关 JWT + RBAC + 对象级租户；`X-Trace-Id` / `X-RateLimit-*` / `Retry-After` / `Deprecation` / `Sunset` 由网关统一注入。
- 幂等：创建类 POST 支持 `Idempotency-Key`，持久化 `(key, tenant, path, request_hash)`，冲突 `40903 IDEMPOTENCY_CONFLICT`。
- 安全：网关限流与 SSRF 边界策略；各层自身保留出站 URL 校验作为可替换性自保。
- 链路：`X-Trace-Id` / `X-Span-Id` / `X-Parent-Span-Id` 贯通，兼容 W3C `traceparent`。

## 4. Nacos 配置清单（唯一配置真相源）

| dataId | 归属 | 内容 |
|---|---|---|
| `common.yaml` | 平台公共 | 基础设施服务发现、公共鉴权/Token、Trace/Storage/Audit 后端开关、公共限流阈值 |
| `gateway.yaml` | `api-gateway` | 路由表、协议兼容豁免清单、白名单、JWT 校验、限流参数、CORS、归一化开关 |
| `auth.yaml` | `auth-service` | issuer、初始管理员、令牌有效期、审计开关 |
| `trace.yaml` | `trace-service` | 保留期、查询分页、索引策略 |
| `storage.yaml` | `storage-service` | 桶、最大对象大小、后端类型 |
| `audit.yaml` | `audit-service` | 保留期、导出上限 |
| `l1.yaml` … `l5.yaml` | 各层 | 各层原生配置（模型后端、MCP、工作流、知识空间、评测套件等），按层作用域管理 |

- 所有服务地址以 Nacos 服务名解析；禁止硬编码 IP:端口、`SetRequestHeader` 静态令牌或跨层硬链接。
- 独立运行模式（脱离微服务体系）可保留本地默认开发配置，但不进入网关/微服务运行时。

## 5. 版本与弃用

- 统一主版本 `v1`；破坏性变更升 `v2` 并保留旧版至少一个弃用周期。
- 弃用响应由网关注入 `Deprecation` / `Sunset` 头；破坏性变更由 `scripts/check-api-contracts.py --base <旧快照>` 在 CI 拦截（字段级）。
