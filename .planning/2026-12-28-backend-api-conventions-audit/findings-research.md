# 网络调研补充：行业 API 规范维度与本仓库对照

> 调研日期：2026-12-28
> 资料来源（在线抓取验证）：
> - Zalando RESTful API Guidelines（`https://zalando.github.io/restful-api-guidelines/`，master 分支 chapters/*.adoc）
> - Google API Improvement Proposals AIP-130/131–136/158/180/185/190/193（`https://cloud.google.com/apis/design/`）
> - IETF RFC 9457 "Problem Details for HTTP APIs"（`https://www.rfc-editor.org/rfc/rfc9457.txt`）
> - OWASP API Security Top 10 2023（`https://owasp.org/API-Security/editions/2023/en/0x11-t10/`）
> - W3C Trace Context（`https://www.w3.org/TR/trace-context/`）
> - OpenAPI Specification 3.1.0（`https://raw.githubusercontent.com/OAI/OpenAPI-Specification/main/versions/3.1.0.md`）

## 本轮新增的 12 个规范维度（首轮审计遗漏）

### 1. API-First / OpenAPI 作为契约真相源
- 依据：Zalando #100/#101/#192、OAS 3.1、AIP-192
- 现状：**代码优先 + 事后快照**。`docs/frontend/openapi-snapshot.json` 是从运行中的 FastAPI `/openapi.json` 导出；Java 服务完全没有 OpenAPI；L5 是原生 `BaseHTTPRequestHandler`，无规范文件。无规范 lint、无 breaking-change diff 工具。

### 2. HTTP 方法与 URL 资源语义
- 依据：Zalando #134/#135/#137/#138/#141/#148/#149、AIP-130/131–136
- 现状：
  - 全平台 APIs 以 `/api` 为基路径（Zalando #135 SHOULD NOT use /api as base path）。
  - `POST /api/traces/retention?days=30`（`TraceController.java:90`）：删除操作用 POST + query 参数，应为 `DELETE /api/traces` 或自定义方法 `:purge`。
  - `GET /api/storage/presign`（`StorageController.java:108`）：GET 请求返回预签名凭证，有副作用语义且应受更严格授权，宜为 POST。
  - `PATCH /admin/keys/{id}` / `POST /admin/backends/{name}/test` 等命名不一致；L3 `POST /v1/runs/{run_id}/approvals/{step_id}` 是合理的自定义方法，但缺 `:action` 形式约定。
  - 查询参数命名不统一：`expiresSeconds`（camelCase，Zalando #130 MUST snake_case）、`limit/actor/action/from/to/cursor` 混用。

### 3. 状态码语义与响应头
- 依据：Zalando #150/#153/#220/#243/#256/#257、RFC 9110
- 现状：
  - 429 仅 L1 数据面部分路径返回 `Retry-After`（`openai.py:346,621,656`）；网关 `RequestRateLimiter` 未统一暴露 `X-RateLimit-Limit/Remaining/Reset`；L2/L3/L4 无 429。
  - 无 `207 Multi-Status`（批量）、无 `412 Precondition Failed`、无 `415 Unsupported Media Type` 显式声明。
  - `L3 api/errors.py:36` 用 500 `internal_error` 处理所有异常，包括本应 400/404/409 的业务错误。
  - `L4 routes_tasks.py:78` 把 `Exception` 一律转 `bad_request(400)`，隐藏了真实 500。

### 4. 错误详情标准（RFC 9457 / AIP-193）
- 依据：RFC 9457 Problem JSON、AIP-193（canonical code + ErrorInfo domain/reason/metadata + 可操作消息 + 不暴露堆栈）
- 现状：Python 4 套 `{"error":{message,type,code}}` 缺少 `details`/field-level 错误定位；Java 无统一错误模型；L3 明文返回 `str(exc)` 有堆栈/内部信息泄露风险；错误消息中文化但不可机读（错误码枚举未统一登记）。

### 5. 幂等性与并发控制头
- 依据：Zalando #229/#230/#231（idempotent POST/PATCH、secondary key）、#230 `Idempotency-Key`、#182 `ETag`/`If-Match`
- 现状：**全后端 0 处** `Idempotency-Key`、`ETag`、`If-Match`、`If-None-Match`。`docs/frontend/api-contract-design.md §5` 已明确「创建类 POST 无客户端幂等键」。L3 有内部 `idem_<...>` 幂等键但只用于步骤执行，不暴露 HTTP 契约。

### 6. 缓存、压缩与条件请求
- 依据：Zalando #155/#156/#157/#227（gzip、partial responses `fields`、缓存声明）
- 现状：无 GZip 中间件（仅 SSE 与任务事件流返回 `Cache-Control: no-cache`）；无 `ETag`/`304`；无 `fields` 部分响应；无 GET 缓存策略文档。

### 7. 分页标准与链接
- 依据：Zalando #159/#160/#248/#161/#254、AIP-158
- 现状：仅 `AuditController.logs` 游标分页且用 `total=-1` 哨兵；其余列表是 `LIMIT` 截断 + `total=本页条数`，无 `next`/`prev`/`self` 链接；无 `page_token` 不透明游标约定。

### 8. 数据格式与字段语义
- 依据：Zalando #118/#120/#123/#124/#125/#169/#171/#173/#238/#240/#255、AIP-140~149
- 现状：
  - 字段命名 snake_case 大体一致，但存在 `tenant`/`tenant_id`、`key`/`object_key`、`traceId`/`trace_id` 漂移。
  - `cost_usd`、`price_input_per_1m_usd`、`daily_cost_budget_usd` 用 `float`（Zalando #173 建议 decimal/money 对象，避免浮点误差）。
  - 时间格式混用（Java `Timestamp` vs Python ISO8601 UTC `Z`）；无 RFC 3339 / ISO 8601 duration 明确声明。
  - `null` 与缺省语义未定义（Python `exclude_none` 未统一、Java `Map.of` 禁 null）；枚举值未约定 `UPPER_SNAKE_CASE`，状态值混用 `active/disabled`、`PENDING/PUBLISHED`、`success/failure`。

### 9. 链路追踪与关联 ID 头
- 依据：Zalando #233/#184 `X-Flow-ID`、W3C Trace Context `traceparent`/`tracestate`
- 现状：自定义 `X-Trace-Id` + `X-Parent-Span-Id` 贯穿 L1–L4 与网关（`IdentityHeaderFilter.java:59`），但**Java 平台服务（audit/trace/storage）不写 Trace span**，且网关 `globalcors.exposedHeaders` 未暴露 `X-Trace-Id`。未与 W3C `traceparent` 互通（可选增强）。

### 10. 版本化、兼容性与弃用
- 依据：AIP-180/181/185、Zalando #113/#114/#115/#116/#187/#189
- 现状：版本策略分裂（`v1`/`admin`/`api`/无版本），无语义化版本元数据、无 `Deprecation`/`Sunset` 响应头、无 OpenAPI diff 兼容性门禁、无 API 清单（API9）。

### 11. 安全规范（OWASP API Security Top 10 2023）
| 风险 | 本仓库实证 |
|---|---|
| API1 BOLA（对象级授权） | `StorageController.download/delete`（`:86,:97`）按 `object_key` 直查，**不校验 `tenant_id`**，任意租户可读写他人对象；`L4 /v1/spaces/{space_id}` 无租户/属主校验 |
| API2 Broken Authentication | 网关 `AUTH_ENABLED=false`；`AuthController.issueToken` 用 HS256 对称密钥且默认弱口令 `aicoding-local-jwt-secret-...`；refresh 令牌轮换非原子 |
| API3 Mass Assignment / 过度暴露 | `POST /api/audit/events` 直接信任客户端 `actor_id`/`tenant_id`/`ip`/`user_agent`（审计伪造）；`UserAdminController.create` 直接接受 `roles`/`tenant_id`；`AuditController.logs` 直接返回 DB 行含 `detail` JSONB |
| API4 资源消耗 | 文件上传无大小限制；`limit` 无上限（audit 1000 / export 50000）；`L3 tool_step` 无超时上限覆写校验；网关有 IP 限流但后端无二次限流 |
| API5 功能级授权 | audit/trace/storage/platform stats 无角色校验；L2/L3/L4 管理接口无鉴权 |
| API7 SSRF | `L3 tool_step._call_http:135` 直接请求 DSL 渲染出的任意 `url`，无私有 IP/域名白名单；`L4 crawler.fetch_page:176` 抓取 LLM/搜索结果中的任意 URL，无内网地址拦截 |
| API8 安全配置错误 | 默认关闭鉴权、CORS `allow_origins=["*"]` + `allow_credentials=True`、OpenAPI `/docs` 默认对所有 FastAPI 服务公开、重复 `l1` 路由 |
| API9 清单管理 | 无 API 清单/版本清单；`docs/frontend/frontend-api-inventory.json` 仅前端消费面 |
| API10 上游 API 消费 | L4 `BaseHTTPClient` 已收敛 POST 不重试（已修），但上游错误体/字段未做严格 schema 校验 |

### 12. 工程化与治理（API 生命周期）
- 依据：Zalando #192/#193、#100/#101、tooling（zally / spectral / openapi-diff）
- 现状：CI 只有 `admin-frontend.yml` 与前端契约路径测试；无 OpenAPI lint、无 breaking change 检测、无 API 使用监控/告警、无规范评审规范。

## 与首轮报告的关系

首轮报告聚焦「入参/出参/错误/鉴权」四项，本轮补齐了：API-First、HTTP 语义、状态码与限流头、幂等与并发、缓存压缩、分页链接、数据格式、链路头、版本弃用、OWASP 安全、API 治理。上述内容合并进 `reports/backend-api-conventions-audit.md` 与 `docs/api-conventions.md`。
