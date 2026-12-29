# 全项目统一 API 契约规范（api-conventions）

> 日期：2026-12-28（按网关统一契约口径修订） · 状态：**定稿**
> 配套：[`docs/api-error-codes.md`](api-error-codes.md)（唯一错误码表）、[`docs/api-inventory.md`](api-inventory.md)（外部路径清单）
> 参考：Zalando RESTful API Guidelines、Google AIP（130/131–136/158/180/185/190/193）、RFC 9457、RFC 9110、OWASP API Security Top 10 2023、W3C Trace Context、OpenAPI 3.1

## 0. 架构契约边界（唯一口径）

```
浏览器 / 外部调用方
   └── api-gateway（唯一外部入口；鉴权、入参校验、出参规范化、错误码、分页、限流头、Trace 头）
         ├── auth-service（平台鉴权源）
         ├── L0 / L1 / L2 / L3 / L4 / L5（各层独立可运行、可整体替换的原生契约节点）
         └── trace / storage / audit / ops（平台横切服务）
```

- **所有请求先经 `api-gateway`**：不存在绕过网关直连内部服务；不鉴权的接口由网关白名单放行后转发。
- **鉴权与规范化归网关**：认证、角色/租户授权、身份头注入、入参/出参规范化、统一错误码、分页、限流头、Trace 头全部在 `api-gateway` 完成；各层按「可替换的 GitHub 同类项目所能约束的规范」实现自身原生协议，不为本平台包络改造层内实现。
- **L1 数据面鉴权是层内能力**：`sk-aic-*` API Key 的签发、校验、限流、配额、用量与成本属于 L1 模型网关本身，替换 L1 时不可绕过；这不是平台鉴权。
- **业务配置归 Nacos**：内部服务发现用 Nacos 服务名，业务运行配置由 Nacos `common.yaml` + `<service>.yaml` 统一下发；env 仅密钥/引导，TOML 仅 standalone 兜底（L2 MCP 静态清单为例外，详见 §6）。

### 0.1 两类外部契约

| 类别 | 适用范围 | 契约形态 | 网关处理 |
|---|---|---|---|
| 平台统一契约 | 管理后台与平台服务调用面（auth / audit / trace / storage / platform / ops，以及 L2–L5 管理面） | 网关统一包络 `{"code":0,"message":"ok","data":<T>,"trace_id":"..."}`；错误包络 §3 | 校验入参、归一出参/错误码、注入身份与 Trace 头 |
| 协议兼容契约 | L0/L1 的 OpenAI 兼容入口（`/v1/chat/completions`、`/v1/models`、`/v1/embeddings`、`/v1/count_tokens`、`/v1/rerank`） | 协议原生（OpenAI 响应与错误体），不套管理面包络 | 网关白名单放行鉴权；透传协议原生响应与 `X-Trace-Id`；L1 自身完成 `sk-aic-*` 鉴权/限流/配额/计量 |

协议兼容清单由网关按**服务 + 路径**显式声明（不是跨层全局路径白名单），前端按同一清单决定是否解包。

### 0.2 路径与版本

- 外部入口由 `api-gateway` 统一路由，路径前缀与版本以编程式 RouteLocator（`GatewayNormalizationConfig`）为准（见 `docs/api-inventory.md`）；禁止在文档与配置中硬编码 IP:端口。
- 版本只保留主版本 `v1`；破坏性变更升 `v2` 并保留 `v1` 至少一个弃用周期，届时由网关注入 `Deprecation` / `Sunset` 头（当前 CORS 已暴露这两个头，尚未有接口进入弃用期）。

## 1. 统一响应包络（网关归一）

### 1.1 成功响应（HTTP 2xx）

```json
{
  "code": 0,
  "message": "ok",
  "data": {},
  "trace_id": "tr_0123456789abcdef"
}
```

- `code`：整数，`0` 表示成功；`message` 成功固定 `"ok"`；`data` 必填（无内容用 `null` 或 `{}`）；`trace_id` 与 `X-Trace-Id` 响应头一致。
- 禁止顶层裸数组、裸 `Map.of`、裸字符串；禁止 `data` 内出现 `java.sql.Timestamp` 或未归一字段（时间统一 RFC 3339 / ISO 8601 UTC `YYYY-MM-DDTHH:MM:SSZ`，金额用 decimal 字符串或整数最小单位，禁止 `float` 参与计费累加）。

### 1.2 列表分页响应（放入 `data`）

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "items": [],
    "total": 42,
    "limit": 100,
    "cursor": "eyJpZCI6NDB9",
    "has_more": true
  },
  "trace_id": "tr_0123456789abcdef"
}
```

- 统一 `items` 键；`total` 未知时为 `null`（禁止 `-1` 哨兵）；`limit` 默认 100、上限 1000（审计导出上限 50000 单独声明）；`cursor` 为不透明字符串，客户端不得解析/构造；`has_more` 与 `cursor` 同步。
- 过滤参数统一 snake_case：`actor_id`、`app_type`、`status`、`tenant_id`、`from`、`to`、`cursor`、`limit`。

### 1.3 错误响应（HTTP 4xx/5xx）

```json
{
  "code": 40000,
  "message": "参数 limit 必须为正整数",
  "error": {
    "type": "invalid_request_error",
    "code": "INVALID_ARGUMENT",
    "details": [
      { "field": "limit", "reason": "out_of_range", "message": "must be between 1 and 1000" }
    ]
  },
  "data": null,
  "trace_id": "tr_0123456789abcdef"
}
```

- `code` 非零整数 + `error.code` 字符串同时存在，见 `docs/api-error-codes.md`；`message` 稳定可操作，禁止堆栈/SQL/内部路径；`data` 固定 `null`；`trace_id` 与 `X-Trace-Id` 一致。
- 协议兼容入口的错误体遵循 OpenAI 原生格式，由网关透传，不套用本节包络。

### 1.4 SSE 与二进制

- SSE 帧统一 `data: {...}\n\n`（业务事件为原生事件体，结束帧 `data: [DONE]`）；流建立前错误按所属类别错误体返回；流中错误以事件帧 `{"event":"error","error":{...}}` 表达。
- 二进制下载成功直出字节，`Content-Type` 与 `Content-Disposition` 明确；错误返回 §1.3 包络。
- 流式约定：`Cache-Control: no-cache`、`X-Trace-Id`、心跳、断线续传（`Last-Event-ID`）、超时与 `AbortController`。

## 2. 入参规范（网关校验 + 各层原生约束）

- 网关对所有外部入口执行统一参数校验（必填、类型、长度、范围、枚举、时间格式、文件大小/类型与路径穿越），非法值返回 §1.3 `INVALID_ARGUMENT`（HTTP 400，不用 422）。
- 各层原生实现按自身生态保持等价约束（Java DTO `@Valid`；Python Pydantic v2 `Field` 约束 + `extra="forbid"`），这是「可替换性」的自保要求，不是平台包络要求。
- 通用边界：`limit ∈ [1,1000]`；`days ∈ [0,3650]`；`top_k ∈ [1,100]`；`temperature ∈ [0,2]`；`expires_seconds ∈ [60,86400]`。
- 字段缺失与 `null` 语义一致：PATCH 仅更新出现且非 `null` 的字段；数组空值用 `[]` 不用 `null`；布尔不用 `null`。

## 3. 错误码表

唯一码表见 [`docs/api-error-codes.md`](api-error-codes.md)（37 项，网关与公共库共用）。HTTP 状态码 ↔ `code` 段 ↔ `error.type` ↔ `error.code` 一一对应，禁止魔法数字；跨层映射上游错误时保持原语义码。

## 4. 鉴权、租户与 RBAC（网关与 auth-service 专属）

- `AUTH_ENABLED=true`；仅网关白名单路径（登录/注册/refresh/OIDC discovery/健康检查）免鉴权。
- 网关验 JWT 后剥离外部伪造身份头，注入 `X-User-Id`、`X-Tenant-Id`、`X-Roles`、`X-Trace-Id`；`globalcors.exposedHeaders` 暴露 `X-Trace-Id`、`X-RateLimit-*`、`Retry-After`。
- 平台授权（角色、对象级 `tenant_id`）在网关或 `auth-service` 完成；下游服务按网络边界信任网关转发，不自建 JWT/RBAC/租户校验体系；防 Mass Assignment（OWASP API3）的 `actor_id`/`tenant_id` 等由网关注入头覆盖。
- **L1 数据面**：`sk-aic-*` API Key 由 L1 自身签发/校验/限流/配额/计量；网关按白名单将登录态或 API Key 请求转发至 L1，不替代 L1 的 Key 鉴权。
- 测试 Token 仅由本地测试脚本调用登录接口发放，生产禁用测试账号。

## 5. 幂等、并发与安全头（网关统一注入）

| 头 | 要求 |
|---|---|
| `Idempotency-Key` | 创建类 POST 支持；网关以 Redis 持久化 `(tenant, key, path, request_hash)` → 首次响应（TTL 默认 3600s，`aicoding.gateway.idempotency.*`），重复返回同结果并回 `X-Idempotent-Replay: true`，参数不同返回 `40903 IDEMPOTENCY_CONFLICT` |
| `ETag` / `If-None-Match` | 平台 GET JSON 响应由网关计算 ETag，命中 `If-None-Match` 返回 `304`；`fields` 查询参数支持响应字段裁剪。`If-Match` 写侧乐观锁为约定项（错误码 `41200 PRECONDITION_FAILED` 已定义，网关尚未统一强制） |
| `X-Request-Id` / `X-Trace-Id` | 入口生成/透传，所有响应回显，错误包络 `trace_id` 一致；兼容 W3C `traceparent` 由网关统一解析/回写 |
| `Retry-After` + `X-RateLimit-Limit/Remaining/Reset` | 429/503 必带 `Retry-After`；限流响应带真实 `X-RateLimit-*`（由网关 Redis 令牌桶真实值生成） |
| `Cache-Control` | SSE `no-cache`；含用户数据的 GET `private, no-store`；可缓存 GET 显式 `max-age` |
| `Content-Encoding: gzip` | 约定：大于 1KB 的 JSON 响应按 `Accept-Encoding` 启用 gzip（SSE 除外）。实现约束：规范化过滤器**不得**手压 gzip 后按 ISO-8859-1 转字符串（会损坏 UTF-8 字节），如启用须交由 `ModifyResponseBodyGatewayFilterFactory` 的 `GzipMessageBodyResolver` 编解码；当前网关未启用该压缩（默认明文 JSON） |
| `Deprecation` / `Sunset` | 弃用接口响应带 RFC 8594 头 + `Link: <docs>; rel="sunset"`（已在 CORS `exposedHeaders` 预置，待首个弃用接口启用） |

- 防 SSRF：出站 URL 校验 scheme、DNS 解析后拒绝私网/环回/链路本地 IP、限制重定向与响应大小（各层作为自身安全约束保留）。
- 审计写失败不得静默（记 `logger.error` + 计数指标）；认证令牌轮换与删除走事务 + 原子条件删除。

## 6. 配置管理（分层单一来源，禁止硬链接与硬配置）

- **三层职责（单一口径）**：
  1. **Nacos（业务运行配置的唯一来源）**：服务地址与服务发现名、业务开关、模型/检索/超时参数、限流/CORS、Trace/Storage/Audit 后端与地址、Python/Java 共享数据库 URL、Redis/RabbitMQ URL、ops 代理地址、保留期等；`common.yaml` + `<service>.yaml`。凭据以 `${ENV_VAR:default}` 占位符引用环境变量，不在 Nacos 写明文。
  2. **env / 根 `.env`（仅密钥与部署引导）**：数据库/Redis/RabbitMQ/SeaweedFS 密码与密钥、Nacos 自身地址/账号/token、部署不可知的对外可达地址（`AICODING_AUTH_ISSUER` 等）、Trace 目录等；由 `scripts/load-env.sh` 统一加载，shell/env 优先于 `.env`。
  3. **层 TOML / `agent.toml`（仅独立运行兜底 + 静态声明）**：不参与微服务业务配置的运行期决策；**唯一例外**：L2 MCP Server 声明清单（命令、参数、挂载、沙箱开关等部署期静态文件）唯一来源为 `agent.toml`，Nacos 不承载该列表。L0 推理引擎不接入 Nacos，使用本地启动参数。
- 禁止在代码、compose、脚本中写死 `127.0.0.1:8xxx`、`host.docker.internal...`、静态令牌等硬链接/硬配置；dev-local 的 Nacos local 组通过 `import.sh --local` 从同一份 `deploy/nacos/configs.yml` 替换容器名端点得到，`up.sh` 不在 dev-local 注入同名 env 覆盖 Nacos。
- 唯一允许常量：Nacos 入口地址/凭据、独立运行模式（standalone/单测）本地默认配置。
- 环境分组：compose 形态 group `aicoding`（容器服务名端点），dev-local 形态 group `aicoding-local`（宿主机端点）；Python 客户端经 Nacos 3 v3 client API（`platform_bridge/nacos_config.py`），Java 经 `spring-cloud-starter-alibaba-nacos-config` + `spring.config.import` 读取。
- 详细配置项、dataId 与例外清单见 [`docs/api-inventory.md`](api-inventory.md) §2。

## 7. 前端消费口径

- `admin/src/shared/api/client.ts` 是唯一 HTTP 出口，按网关契约自动解包成功包络、构造 `ApiError`（`bizCode`/`traceId`）；协议兼容路径清单与网关按服务+路径声明保持一致，直通不解包。
- `streamSSE` / `streamText` 支持 401 刷新、超时、AbortController 清理与 SSE 帧错误事件解析。

## 8. 工程治理与契约测试

- **OpenAPI 3.1 真相源**：网关统一导出外部契约 OpenAPI（`docs/openapi/gateway.json`），聚合各层原生 OpenAPI 作为内部契约参考；禁止以「事后手工快照」充当真相源。
- **CI 门禁**：`scripts/check-api-contracts.py` 校验包络/错误码/命名/状态码/请求响应 schema，并做字段级 breaking-change diff；`admin/tests/contract` 覆盖网关契约的请求/响应 schema 与全部平台路径。
- **API 清单**：`docs/api-inventory.md` 列出网关外部路径、契约类型、鉴权级别、弃用状态与 Nacos 配置清单。
- **可观测**：审计写失败告警；网关统一 Trace span 落盘与 API 使用量/错误率/延迟 Prometheus 指标。
