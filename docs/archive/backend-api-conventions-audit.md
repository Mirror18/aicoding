> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

# 后端与各层 API 规范全面审计与整改计划（v2）

> 日期：2026-12-28 · 审计范围：`platform-services`（Java 微服务）、`L0~L5`（Python 层）、`platform_bridge`、`api-gateway`、`admin` 调用面
> 证据清单：`.planning/2026-12-28-backend-api-conventions-audit/findings.md`（代码实证）、`findings-research.md`（行业规范在线调研与对照）

## 决策已定（2026-12-28 用户确认）

1. **所有 HTTP 接口统一包络**（管理面与数据面、L0–L5、Java 平台服务、L5 报告服务）：`{"code": 0, "message": "ok", "data": <T>, "trace_id": "..."}`。
2. **业务错误用非零整数 `code` + `error.code` 字符串**（同时存在），完整码表见 `docs/api-error-codes.md`。
3. **鉴权要做**：网关默认开启 + 下游服务租户/角色/对象级校验；**同步发放测试 Token**（`scripts/issue-test-token.sh`）。
4. **范围不限于入参/出参**：按行业规范补全 16 个维度。
5. 规范定稿见 [`docs/api-conventions.md`](../api-conventions.md) 与 [`docs/api-error-codes.md`](../api-error-codes.md)。

---

## 一、规范全景对照（16 个维度）

参考依据：Zalando RESTful API Guidelines、Google AIP（130/131–136/158/180/185/190/193）、RFC 9457 Problem Details、RFC 9110、OWASP API Security Top 10 2023、W3C Trace Context、OpenAPI 3.1。

| # | 维度 | 现状评级 | 核心问题 |
|---|---|---|---|
| 1 | 入参校验 | 严重缺失 | Java 全裸 `Map`；L3 全手解析；数值/枚举/长度无约束 |
| 2 | 出参包装与响应模型 | 严重缺失 | 管理面无统一包络；全后端无 `response_model`/DTO；列表键名 6+ 种 |
| 3 | 错误模型 | 缺失/分裂 | Java 3+ 种字符串错误体；Python 4 套相似助手 + 422 未归一；L3 明文 500 |
| 4 | 鉴权与分级授权 | 严重缺失 | 网关 `AUTH_ENABLED=false`；Java 平台服务无鉴权；对象级/租户隔离缺失 |
| 5 | 分页/过滤/排序 | 部分 | 仅审计日志游标分页（`total=-1` 哨兵）；其余 `LIMIT` 截断无法翻页 |
| 6 | HTTP 方法与资源语义 | 缺失 | `POST .../retention?days` 删除、`GET /presign` 有凭证副作用、camelCase 查询参数 |
| 7 | 状态码与限流响应头 | 部分 | 429 `Retry-After` 仅 L1 部分路径；无 `X-RateLimit-*`；业务错误误用 400/500 |
| 8 | 幂等性与并发控制 | 缺失 | 全后端 0 处 `Idempotency-Key` / `ETag` / `If-Match`；refresh 轮换非原子 |
| 9 | 缓存/压缩/条件请求 | 缺失 | 无 GZip、`ETag`、`304`、`fields` 部分响应、缓存策略声明 |
| 10 | 字段命名/时间/数值格式 | 部分 | `tenant`/`tenant_id`、`traceId`/`trace_id` 漂移；Java `Timestamp` vs Python ISO8601；金额用 `float`；状态枚举大小写混用 |
| 11 | 链路追踪与关联 ID | 部分 | 自定义 `X-Trace-Id` 贯通 L1–L4，但 Java 平台服务不写 span；网关未暴露 `X-Trace-Id`；未兼容 W3C `traceparent` |
| 12 | API-First / OpenAPI / 契约测试 | 部分 | 仅 FastAPI 自动导出且仅比路径；Java 与 L5 无 OpenAPI；无 lint/breaking-change 门禁 |
| 13 | 版本化与弃用 | 缺失 | `/v1`、`/admin`、`/api`、无版本并存；无 `Deprecation`/`Sunset` 头与 API 清单 |
| 14 | 安全基线与输入边界 | 严重缺失 | 文件上传无大小/类型/路径穿越限制；SSRF 无内网拦截；CORS `*` + credentials；默认弱 JWT 密钥 |
| 15 | 审计与可观测 | 部分 | 审计写入 `catch (Exception ignored)`；平台服务无 API 调用指标/告警 |
| 16 | 事务与数据一致性 | 部分 | `UserAdminController.delete` 无事务；`refresh` 先删后签；并发写竞态 |

## 二、重点问题与代码证据

### 2.1 入参（P0）
- Java 5 个 Controller 全部 `Map<String,Object>`：`AuthController.java:85,103,125,158`、`UserAdminController.java:71,95`、`AuditController.java:18`、`StorageController.java:63`；`pom.xml` 无 `spring-boot-starter-validation`、无 `@Valid`、无 DTO。
- 数值无范围：`limit` 可为负（多个 Java Controller）、`days` 可为负会删未来 Trace（`TraceController.java:90`）、`expiresSeconds` 无上限（`StorageController.java:108`）。
- 文件无限制：`StorageController.java:63-76` 无大小/类型/路径穿越校验。
- L3 全部 16 路由 `await request.json()` 手解析（`workflows.py:20`、`runs.py:21`、`approvals.py:23`、`schedules.py:21`），OpenAPI 无请求 schema。
- L1 数据面手解析、`admin.py:29-78` Pydantic 字段无 `ge/le`；L4 `routes_spaces.py:18-46`、`routes_internal.py:35` 无约束/手解析；L2 `app.py:120-127` probe 吞异常。

### 2.2 出参（P0）
- 管理面无统一包络（决定引入 `{"code","message","data","trace_id"}`）；数据面保持原生 OpenAI 格式。
- 列表键名：`items`/`keys`/`backends`/`workflows`/`spaces`/`runs`/`spans`/`tree`；`total` 多数是本页条数；`AuditController.logs:69` 用 `total=-1`。
- 命名/格式漂移：`tenant` vs `tenant_id`、`key` vs `object_key`、`traceId` vs `trace_id`；Java `Timestamp` 直出 vs Python `YYYY-MM-DDTHH:MM:SSZ`；导出接口裸 `String`/`PlainTextResponse` 缺 Content-Type；金额 `float`。
- 全后端无 `response_model` / DTO record。

### 2.3 错误（P0）
- Java 无 `@RestControllerAdvice`；错误体 3+ 种，前端 `apiRequest` 只认 `error.message`/`detail.message`，字符串 `error` 丢消息。
- FastAPI `RequestValidationError` 422 未归一；L3 `api/app.py:114` 明文 500 `str(exc)`；L4 `routes_tasks.py:78` 把全部异常转 400。
- 缺少 RFC 9457 / AIP-193 意义上的 `details`（字段级错误定位）、`trace_id`、可机读错误码枚举。

### 2.4 鉴权与安全（P0，OWASP API1/2/3/4/5/7/8）
- `api-gateway/application.yml:113` `AUTH_ENABLED=false`；`IdentityHeaderFilter.java:38` 关闭时直接放行，`/v1/**` 无条件绕过。
- 网关注入 `X-User-Id/X-Tenant-Id/X-Roles`，但 audit/trace/storage 完全不读；**`StorageController.download/delete:86,97` 不校验 `tenant_id` → BOLA**；`POST /api/audit/events` 信任客户端 `actor_id`/`tenant_id`/`ip` → 审计伪造；`L4 /v1/spaces/{space_id}` 无属主校验。
- **SSRF**：`L3 tool_step.py:135` 直接请求 DSL 渲染的任意 `url`；`L4 crawler.py:176` 抓取搜索/LLM 给出的任意 URL，均无内网地址拦截。
- API8：`AuthController.java:200` HS256 默认弱密钥；`L2/L3/L4` CORS `allow_origins=["*"]` + `allow_credentials=True`；FastAPI `/docs` 默认公开；`application.yml` 两条同 id `l1` 路由；`globalcors.exposedHeaders` 缺 `X-Trace-Id`。

### 2.5 其他行业规范缺口（P1/P2，首轮遗漏）
- **幂等**：0 处 `Idempotency-Key`；`AuthController.refresh:114` 先删后签非原子；`UserAdminController.delete:139` 无事务。
- **限流头**：网关 `RequestRateLimiter` 未输出 `X-RateLimit-*`；L1 仅个别 429 带 `Retry-After`。
- **分页**：无 `next`/`prev`/`page_token`；无统一 `limit` 上限策略。
- **HTTP 语义**：`POST /api/traces/retention?days=30`（删除）、`GET /api/storage/presign`（签发凭证）、`expiresSeconds`（camelCase）。
- **缓存/压缩**：无 GZip、ETag/304、部分响应 `fields`。
- **版本/弃用**：无语义化版本、`Deprecation`/`Sunset`、OpenAPI diff 门禁、API 清单。
- **链路**：Java 平台服务无 span 落盘；未支持 W3C `traceparent`（可选）。
- **治理**：CI 仅前端契约路径测试，无 OpenAPI lint（Spectral/Zally）、无 breaking-change 检测、无 API 使用监控。

## 三、目标规范（写入 `docs/api-conventions.md`）

1. **响应包络**
   - 管理面（所有 `/admin/**`、`/api/**` 管理端点、L5）：`{"code": 0, "message": "ok", "data": <T>, "trace_id": "..."}`；列表 `data` 为 `{"items": [...], "total": int|null, "limit": int, "cursor": str|null, "has_more": bool}`。
   - 错误（管理面）：`{"code": <非0整数或业务码>, "message": "...", "error": {"type": "...", "code": "UPPER_SNAKE", "details": [...]}, "trace_id": "..."}`，HTTP 状态码遵循 RFC 9110，兼容 RFC 9457 扩展字段。
   - 数据面（`/v1/**` OpenAI 兼容、`/v1/spaces` 等既有业务读接口按迁移策略定）：保持协议原生格式，错误沿用 `{"error": {"message","type","code"}}`，补 `details` 与 `trace_id`。
   - 前端 `apiRequest` 同步支持包络解包 `data` + 多错误体归一。
2. **入参**：Java `record` DTO + `@Valid` + 约束注解；Python Pydantic v2 `BaseModel` + `Field(ge/le/min_length/max_length/pattern)`；禁止路由内裸 `request.json()`；统一 `limit` 上界与 `cursor` 不透明化。
3. **鉴权**：网关 `AUTH_ENABLED=true` 默认；下游 Java 服务经 Spring Security 校验网关注入头并做对象级 `tenant_id` 校验；Python 管理面增加统一鉴权依赖（JWT/管理令牌）；RBAC scope 矩阵（`admin`/`operator`/`user`/`service`）。
4. **幂等/安全**：写接口 `Idempotency-Key`；`ETag`/`If-Match` 乐观锁；上传大小/类型/路径白名单；HTTP 工具与爬虫 SSRF 内网拦截；`Retry-After` + `X-RateLimit-*`；错误不返回堆栈。
5. **契约与治理**：OpenAPI 3.1 作为真相源（Java 接 springdoc，L5 补静态 spec）；CI 加 Spectral lint + openapi-diff 破坏性变更门禁 + 请求/响应 schema 契约测试；`Deprecation`/`Sunset` 与 API 清单。

## 四、分阶段落地计划（约 12 人日）

| 阶段 | 内容 | 交付物 | 估时 |
|---|---|---|---|
| P0-0 规范定稿 | 写 `docs/api-conventions.md`：包络、错误码表、分页、鉴权矩阵、字段/时间/命名、幂等与安全头 | 规范文档 + 前端适配方案 | 0.5d |
| P0-1 Java 公共骨架 | `common` 加 `ApiResponse`/`PageData`/`ProblemError`/`GlobalExceptionHandler`/`RequestContext`；`pom` 加 validation + springdoc + security；网关鉴权默认开、修重复 `l1` 路由与 CORS 暴露头 | 公共模块 + 网关配置 | 1.5d |
| P0-2 Java 全量改造 | 14 个 Controller `Map` → DTO record + `@Valid`；响应包络化；租户/角色校验；事务修复；上传/分页/删除范围校验 | Java 服务改造 | 2.5d |
| P0-3 Python 全量入参+包络+鉴权 | L3 全量 Pydantic；L1/L2/L4/L5/L0 补约束与 `RequestValidationError` 归一；**所有 HTTP 响应统一包络**；L2/L3/L4/L5 管理面鉴权与租户隔离 | 各层 `api/` + `admin/client.ts` | 2.5d |
| P1-1 安全加固 | SSRF 拦截（L3 tool_step、L4 crawler）、上传限制、幂等键、refresh 原子轮换、审计告警、`X-RateLimit-*` | 公共中间件 + 客户端 | 1.5d |
| P1-2 契约与治理 | Java springdoc + L5 静态 OpenAPI；Spectral lint + openapi-diff + schema 契约测试进 CI；API 清单与弃用头 | OpenAPI + CI 工作流 | 1.5d |
| P2 体验与可观测 | GZip、ETag/304、`fields` 部分响应、Java 平台服务 Trace span、API 使用监控 | 中间件 + 指标 | 0.5d |

**建议先执行 P0-0 ~ P0-2（4.5d）**，解决统一包络、Java 裸接口与鉴权三大阻断问题；随后 P0-3 拉齐 Python 与前端。

## 五、三项决策已落地

1. 包络定为 `{"code": 0, "message": "ok", "data": ..., "trace_id": ...}`，业务错误用非零 `code` 整数 + `error.code` 字符串 → 见 `docs/api-conventions.md §1/§3`、`docs/api-error-codes.md`。
2. 所有 HTTP 接口（含数据面与 L4 业务接口）全部纳入包络 → 见 `docs/api-conventions.md §0/§7`。
3. 鉴权开启后同步发放测试 Token → 见 `docs/api-conventions.md §4.3`（`scripts/issue-test-token.sh` + 测试账号环境变量，接入 `smoke.sh` / `start-all.sh` / 测试 fixture）。
