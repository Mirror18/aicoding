# Findings: 后端与各层 API 规范审计

> 日期：2026-12-28 · 本轮只审计、不改业务代码。
> 范围：platform-services（Java 微服务）、L1~L5（Python 层）、admin 前端调用面、platform_bridge。

## 1. 后端服务全貌（HTTP 入口）

### 1.1 platform-services（Spring Boot，无 DTO/无校验注解/无统一响应包装）

| 服务 | 文件 | 路由数 | 入参形态 | 出参形态 |
|---|---|---:|---|---|
| auth | `AuthController.java` | 8 | `Map<String,String>` | `Map<String,Object>` / `ResponseEntity<?>` |
| auth | `UserAdminController.java` | 4 | `Map<String,Object>` + `@RequestParam` | `Map<String,Object>` |
| audit | `AuditController.java` | 4 | `Map<String,Object>` + `@RequestParam` | `Map<String,Object>` / `String`(NDJSON) |
| audit | `PlatformStatsController.java` | 1 | 无 | `Map<String,Object>` |
| trace | `TraceController.java` | 6 | `@RequestParam` / `@PathVariable` | `Map<String,Object>` / `String`(JSONL) |
| storage | `StorageController.java` | 6 | `MultipartFile` + `@RequestParam` / `HttpServletRequest` | `Map<String,Object>` / `ResponseEntity<byte[]>` |
| api-gateway | `IdentityHeaderFilter.java` | 过滤器 | Header | 路由转发 |

- 全量 Java 业务源码仅 14 个文件；`pom.xml` 只有 Spring Boot 基础依赖 + JDBC + OAuth2；
  **无 `spring-boot-starter-validation`、无 `@Valid`、无 DTO 类、无 `@RestControllerAdvice`、无 OpenAPI/Swagger**。
- `Map.of(...)` 直接作为响应体，null 值会抛 `NullPointerException`（如 `Map.of` 不接受 null）。

### 1.2 Python 层（FastAPI）

| 层 | 路由文件 | 路由数 | 入参校验 | 出参 Schema | 错误结构 |
|---|---|---:|---|---|---|
| L1 | `api/admin.py`, `openai.py`, `traces.py`, `app.py` | 21 | 仅 admin 部分 Pydantic；数据面 `await request.json()` 手解析 | 无 response_model | `{"error":{"message","type","code"}}`（OpenAI 风格），另有 passthrough_body |
| L2 | `api/runs.py`, `app.py` | 6 | `CreateRunRequest` Pydantic（task 非空），probe 手解析 | 手写 `serialize_*` dict | `{"error":{"message","type","code"}}`（HTTPException 处理器） |
| L3 | `api/workflows.py`, `runs.py`, `approvals.py`, `schedules.py`, `app.py` | 16 | **全部 `await request.json()` 手解析，无 Pydantic 请求模型** | 无 response_model，直接返回 dict | `{"error":{"message","type","code"}}` |
| L4 | `api/routes_*.py`, `app.py` | 26 | 部分 Pydantic（BaseModel 无字段约束）；部分手解析 | 无 response_model，直接 `model_dump` / dict | `{"error":{"code","message","type"}}` |
| L5 | `serve.py` | 原生 HTTP | 手解析 | 手写 JSON | 手写 |
| L0 | `api/`（子 git） | OpenAI 兼容 | 手解析 | 无 | 手写 |
| platform_bridge | `audit_client.py` 等 | 客户端库 | — | — | — |

### 1.3 现有规范与契约文档

- 各层 `CONVENTIONS.md` 有代码风格/错误体/ID/时间格式约定（L1/L2/L3/L4 都写了统一错误体 `{"error": {"message","type","code"}}`）。
- `docs/frontend/api-contract-design.md` + `openapi-snapshot.json` + `frontend-api-inventory.json` + `tests/contract/api-contract.test.ts`：
  前端已有契约快照与自动比对，但**只覆盖 L0–L5 FastAPI 的 `/openapi.json` 路径存在性与方法**，不含 Java 服务，也不校验请求/响应字段形状。
- `docs/integration.md`、`docs/architecture-audit.md`、`docs/database-design-audit.md` 为设计与审计文档。

## 2. 已确认的规范缺口（按维度）

### 2.1 入参规范（最严重）

1. **Java 服务全部裸 `Map` 入参，无类型/必填/长度/枚举校验**（`AuthController.java:85,103,125,158`、`UserAdminController.java:71,95`、`AuditController.java:18`、`StorageController.java:63`）。
   - 例：`/api/login` 空密码走 BCrypt 匹配后 401；`username` 未在登录处校验格式；`/api/audit/events` 任意字段缺失都落 `"unknown"` / `"anonymous"`。
   - `UserAdminController.list` `limit` 即使传负数也只 `Math.min(limit,500)`，SQL `LIMIT -1` 行为不确定；`AuditController.logs`、`TraceController.list`、`StorageController.list` 同样无 `limit >= 1` 校验。
   - `TraceController.cleanup` `days` 无范围校验（负数会把未来数据删掉）。
   - `StorageController.presign` `method` 仅 `PUT` 特殊处理，其余一律 GET；`expiresSeconds` 无上限。
   - `StorageController.upload` 无文件大小/类型限制，`path` 未做路径穿越过滤（仅 `replaceAll("^/+|/+$")`）。
2. **Java 异常无统一映射**：非法 JSON、缺 `@RequestParam`、SQL 异常均走 Spring 默认 `{"timestamp","status","error","path"}` 或 500 白页；`UserAdminController.ForbiddenException` 只在单个 Controller 内 `@ExceptionHandler`，返回 403 `{"error": "..."}`（字符串）。
3. **L3 全部接口绕过 Pydantic**：`workflows.py:20`、`runs.py:21`、`approvals.py:23`、`schedules.py:21` 均 `await request.json()`，手工 `body.get(...)`；缺字段/类型错误时直接 `500` 或静默默认，FastAPI 自动生成的 OpenAPI 无请求体 schema。
4. **L1 数据面手解析**：`openai.py` 多处直接 `await request.json()`，无统一字段校验与 422 结构；`admin.py` 的 Pydantic 模型无 `ge/le/min_length` 约束（`rpm_limit`、`daily_token_quota` 可为负）。
5. **L4 部分模型无约束**：`DocumentUpload`、`DirectoryMount`、`SearchRequest`、`SpaceCreate` 等多数字段只有类型标注无 `Field(ge=..., min_length=...)`；`top_k`、`max_files` 无上限。L4 `routes_internal.py:35` 等内部回调也手解析。
6. **L2 `admin_probe_mcp_tool` 手解析 + 吞异常**（`app.py:120-127`），错误 JSON 静默变 `{}`。
7. **Java 与 Python 的 400/422 语义不一致**：Python 用 Pydantic 时 422（前端 `apiRequest` 归一为参数错误），Java 用 400 或 500，且错误体不同。

### 2.2 出参规范

1. **无统一响应包装**：全后端均为「裸业务 JSON」，列表页各自为政：
   - `items` + `total`：`UserAdminController.list`、`AuditController.logs`、`StorageController.list`、`TraceController.list`
   - `keys`：`L1 /admin/keys`；`backends`：`L1 /admin/backends`；`workflows`：`L3 /v1/workflows`；`spaces`：`L4 /v1/spaces`；`runs`：`L2 /v1/runs`
   - `total=-1` 哨兵值：`AuditController.logs:69`（游标翻页时用 -1 表示未知总数），非标准且前端需特判。
2. **字段命名不统一**：同一概念跨服务/跨层存在 `tenant_id` / `tenant`、`object_key` / `key`、`trace_id` / `traceId`、`actor_id` / `actor`、`duration_ms` / `latency_ms`；Java 直接 `queryForList` 返回 DB 行（snake_case）与手工 `Map.of` 混用。
3. **时间格式不统一**：Java `jdbc.queryForList` 返回 `java.sql.Timestamp`，Jackson 序列化为 `2026-12-28T12:00:00.000+00:00` 或毫秒数；Python 层约定 ISO8601 `YYYY-MM-DDTHH:MM:SSZ`（`TraceController.exportJsonl` 专门做了 Timestamp 转 Instant 修正，其余接口未做）。
4. **文本响应无 Content-Type**：`AuditController.export`、`TraceController.exportJsonl` 返回 `String`（`text/plain` 或 `application/json` 依 Spring 协商），`L4 routes_research.py:87` 返回 `PlainTextResponse`；前端按 JSON 解析会失败。
5. **Java 错误体 3 种以上**：`{"error":"invalid_credentials"}`、`{"error":"weak_password","message":"..."}`、`{"error":"username required, password >= 6 chars"}`、`{"error":{"message","type","code"}}`（L2–L4）；前端 `apiRequest` 仅兼容 `error.message` 与 `detail.message`，Java 的 `error` 为字符串时 `message` 丢失。
6. **未声明 response_model**：所有 FastAPI 路由无 `response_model`，`/openapi.json` 只有请求侧（且有 Pydantic 时才有）没有响应 schema，前端契约测试无法校验响应字段。
7. **无分页约定**：仅 `AuditController.logs` 用游标分页，其余列表全是 `LIMIT` 截断且 `total` 实际是「本页条数」（`UserAdminController.list:67`、`TraceController.list:39`、`StorageController.list:82`），无法翻页。

### 2.3 错误与横切规范

1. **鉴权缺口**：
   - Java 服务（auth 除外）**无鉴权**：audit/trace/storage/platform stats 全部匿名可读写（含 `POST /api/traces/retention` 删除、`DELETE /api/storage/objects/**`、`GET /api/storage/presign` 签发预签名 URL）。
   - `UserAdminController.requireAdmin` 自解析 JWT + 只检查 `roles.contains("admin")`，与 Spring Security 过滤器链分离；`AuthController.userinfo` 也自解析。
   - **网关默认关闭鉴权**：`application.yml:113` `aicoding.gateway.auth-enabled: ${AUTH_ENABLED:false}`；`IdentityHeaderFilter.java:38` 在 `authEnabled=false` 时直接放行，且 `/v1/**` 无条件绕过鉴权；同时网关已注入可信 `X-User-Id/X-Tenant-Id/X-Roles` 头，但下游 Java 服务（audit/trace/storage）完全不读取这些头，租户隔离形同虚设。
   - `application.yml` 存在**两条同 id 的 `l1` 路由**（`:26` 数据面 `Path=/v1/**` 与 `:62` `Path=/api/l1/**`），配置语义含糊；`globalcors.exposedHeaders` 未包含 `X-Trace-Id`，前端取不到链路 ID。
   - Python 层 L1–L4 管理接口均无 RBAC/租户隔离（L1 靠网关注入 admin token，L2/L3/L4 无鉴权）；`tenant_id` 由客户端任意传入（如 L4 `tenant_id` 查询参数、L1 `KeyCreateRequest.tenant`）。
2. **审计吞异常**：`AuthController.insertAudit:212`、`UserAdminController.audit:151` 均 `catch (Exception ignored) { }`，审计写失败无声。
3. **全局异常处理器覆盖不全**：L1 仅处理 `GatewayError`，L2 仅处理 `HTTPException`，L3 处理 `Exception`（会吞掉 HTTPException 细节），L4 处理 `Exception`；FastAPI 默认 `RequestValidationError` 返回 422 `{"detail":[...]}`，与统一 `{"error":...}` 不一致。
4. **幂等与并发**：创建类 POST 无 `Idempotency-Key`；`AuthController.refresh` 轮换刷新令牌先删后签，并发刷新会互相踢掉；`UserAdminController.delete` 先删 users 再删 roles 无事务。
5. **版本化**：L1/L2/L3/L4 数据面 `/v1/...`，管理平台 Java `/api/...`，L1 管理面 `/admin/...`，L5 无版本；无统一 `/api/v1` 或版本协商策略。
6. **可观测**：`platform_bridge` 提供 trace 中间件与 audit client，但 Java 服务仅 `TraceIdFilter` 注入 MDC，未写 Trace span；部分错误响应不带 `X-Trace-Id`。

## 3. 前端契约对齐现状（admin）

- `docs/frontend/api-contract-design.md` 明确前端 `apiRequest` 兼容 `{"error":{"message","code"}}` 与 `{"detail":{"message","code"}}`。
- 已登记问题：`streamSSE`/`streamText` 无 401 刷新与超时处理；L4 `workspace/api.ts` 重复消费面；创建类 POST 无幂等键。
- `admin/tests/contract/api-contract.test.ts` 仅比对路径/方法，不覆盖 Java 服务与响应字段形状。

## 4. 初步结论

现状是**「各层各自为政，只有错误体在 Python 层有松散共识，Java 服务几乎完全无规范」**：
- 入参：Python 层部分 Pydantic（L1 admin / L2 / L4 部分），L3 与 Java 全部裸解析；
- 出参：全后端无统一包装、无 response_model、无统一分页/时间/命名；
- 错误：Python 层 4 套相似但有差异的错误助手 + FastAPI 默认 422，Java 层 3+ 种字符串错误体；
- 横切：Java 平台服务无鉴权、无校验、无统一异常处理、无事务边界。
