# Findings: 全栈代码全貌 / 文档整理 / 协议规范 / 层替换审计（2026-12-28）

> 以代码为准，逐层核对前端 admin → api-gateway → platform-services → L0–L5 → platform_bridge → 文档。
> 本轮为审计（不改业务代码），证据均给出文件与行号/命令输出。

## 1. 实际代码全貌（与 README 口径的差异）

- 实际拓扑：`admin(:8080 Vue3)` → `api-gateway(:8088 Spring Cloud Gateway)` → `platform-services(auth/audit/trace/storage)` + `L1–L5(Python)`；L0(:8000) **当前未部署在 compose**，仅本地/独立运行。
- 关键事实：`README.md` 仍写「Unity 后台 :8080 + L0–L4 + Web(:8080)」「SQLite 已退役统一 PostgreSQL」「7 项冒烟」，未提 `api-gateway:18088`、Java 5 服务、Nacos/SeaweedFS/Loki/Prometheus、OIDC PKCE 登录、`AUTH_ENABLED=true`、统一包络。README 的最后变更记录停在 2026-12-25，末尾却追加了 2026-12-27 段落。
- 文档总数 860 个 md（含各层 docs/phase-reports）；根文档目录分散：`docs/`（规范/审计/计划/报告/OpenAPI/前端快照）、`reports/`（4 份审计与问题清单）、`.planning/`（4 个已完成任务目录）。`docs/plans/` 里同时存在 v3 方案、落地计划、前端补充方案，彼此口径不一致（见 §3）。

## 2. 已验证的代码级缺陷（协议/规范/实现不一致）

### D1 响应增强中间件完全失效（高）
- `platform_bridge/response_enhancements.py` 同时存在死代码 `ResponseEnhancementsASGI` 和 `_enhance_http_middleware`/`install_response_enhancements`。
- `install_api_envelope` 与 `install_response_enhancements` 都通过 `app.user_middleware.append(Middleware(BaseHTTPMiddleware, ...))` 安装；L1/L2/L3/L4 的 `create_app` 均按 envelope → enhancements → trace 的顺序调用。Starlette 构建栈时后 append 的位于外层，因此 **enhancements 在 envelope 之外**，看到的是「未包络的原响应」而非统一包络；且 `BaseHTTPMiddleware` 的 `call_next` 返回 `StreamingResponse`，`response.body` 为 None → `_enhance_http_middleware` 直接 return。
- 实测（`cd L2-agent-runtime && .venv/bin/python`，构造 envelope+enhancements+trace 最小 app）：`GET /v1/runs` 无 `ETag`、无 `Content-Encoding`、无 `fields` 裁剪；`If-None-Match` 返回 200 而非 304。L1 同理无 ETag/gzip/fields/304。而 `docs/api-conventions.md §5`、`docs/api-inventory.md §3`、`reports/unified-api-governance-plan.md` R6 声明这些能力已落地。**结论：规范说有，代码没有；CI 与测试未覆盖。**

### D2 `PROTOCOL_NATIVE_PREFIXES` 会误伤平台业务层（高）
- `platform_bridge/envelope.py:221`：协议原生豁免是全局路径白名单 `("/v1/chat/completions","/v1/models","/v1/embeddings","/v1/count_tokens","/v1/rerank")`，**不含层/服务维度**。
- L2/L3/L4 同样调用了 `install_api_envelope(app)`，其响应因此全被当成协议原生而不包络；前端 `admin/src/shared/api/client.ts` 同一名单也不解包。已核对 L1/L2/L3/L4 实际路由：L2/L3/L4 均无这 5 个路径（本次侥幸未触发），但规则是「按路径全局豁免」，任何业务层新增 `/v1/models` 等即静默破坏统一契约；更重要的是 L0 的 `/v1/*` 根本没装 envelope，所以名单实际只对 L1 有意义。应改为按 app/层或服务标识配置豁免（如 `install_api_envelope(app, protocol_native_prefixes=...)` 仅在 L1 传参）。

### D3 Python 层鉴权/租户/角色代码成为死代码（高）
- `platform_bridge/auth.py` 定义 `get_principal`/`Principal.require_roles`/`require_tenant`，`docs/api-conventions.md §4.2` 要求 L2/L3/L4/L5 管理面统一 FastAPI 鉴权依赖校验网关注入头并做对象级租户校验。
- 全仓库 grep：`get_principal`、`require_tenant`、`require_roles` 在 `platform_bridge/auth.py` 之外 **0 次引用**。
- L4 `routes_spaces.py:63` `list_spaces(tenant_id: str | None = None)` 允许客户端任意传 `tenant_id`；L2/L3 的 runs 完全不识别 tenant；L5 `serve.py` 也完全无鉴权。网关 JWT 验签后的 `X-User-Id/X-Tenant-Id/X-Roles` 在 Python 层无人消费 → 跨租户越权（BOLA/IDOR）真实存在。
- `docs/api-inventory.md §1` 表格声称 L2/L3/L4「JWT + 租户」，L5「JWT」，与代码不符。

### D4 幂等仅 Java 单进程内存实现，Python 层全缺（高）
- `platform-services/common/.../IdempotencyFilter.java` 用单进程 `ConcurrentHashMap` 缓存 `(tenant, key) -> path`，TTL 10 分钟；**不存储首次响应 body/status**，重复请求只是加 `X-Idempotent-Replay: true` 后继续走 chain，因此重复 POST 仍会重复创建/计费/扣配额；多实例下缓存不共享；不校验请求参数哈希（规范 §5 要求「重复返回同结果，参数不同返回 40903」）。
- Python 层 L1/L2/L3/L4 的创建类 POST 完全没有 `Idempotency-Key` 处理，`docs/api-conventions.md §5` 与 `docs/api-inventory.md §3` 声称全项目支持。注意规范 §5 把 `/v1/chat/completions` 也列入幂等，而该端点本身是协议原生且计费，风险最大。

### D5 OpenAPI 契约门禁是空壳（中高）
- `scripts/check-api-contracts.py` 的 `check_lint` 只检查 `paths` 非空和每个 operation 有 `responses`；`diff_breaking` 只检查路径/方法删除；完全不校验包络、错误码、字段 schema、请求/响应形状（docstring 宣称「lint + 统一包络声明检查」）。
- `docs/openapi/l1.json` 23 个 operation 中 **22 个成功响应 schema 为 `{}`**（空对象），`components.schemas` 仅 7 个（请求模型 + ValidationError）；`l5.json` 与 `platform-services.json` 的所有响应均无 content schema。
- `admin/tests/contract/api-contract.test.ts` 仍只校验「前端端点路径存在于 OpenAPI 快照」，且只覆盖 `l1..l4`；`snapshot.services` 仅含 `l1..l4`（4 个），根本不含 `l5` 与 `platform-services`。所谓「升级为请求/响应 schema 契约校验」与「纳入 Java 平台服务」未落地。
- `.github/workflows/unified-api-contract.yml` 的 PR paths 过滤不含 `admin/**` 与 `docs/frontend/**`，而 `admin-frontend.yml` 的 `npm run discover` 会重写 `docs/frontend/` 并要求 `git diff --exit-code`；两份工作流的触发条件与实际产物不同步。

### D6 文档口径与代码冲突清单（中高）
1. L1 `/admin/traces`：OpenAPI 描述「流式倒序读取 `$AICODING_TRACE_DIR/*.jsonl`」；代码 `gateway/api/trace.py:37` 已支持 `AICODING_TRACE_BACKEND=db` 直写 PG；`docs/layer-replacement-guide.md §3` 仍要求「迁至 trace-service」，`docs/layer-replacement-guide.md §8` 仍说「6 层各自写共享 JSONL」。
2. `docs/layer-replacement-guide.md §9`：「仅 L1 数据面做 API Key 鉴权，其他层与内部回调不引入额外鉴权」；而 `docs/api-conventions.md §4.2` 要求 L2–L5 校验 JWT/租户、内部回调用内部令牌；两份文档直接冲突，且由 §9 的口径解释了 D3 为何没人实现。
3. `docs/plans/2026-12-28-微服务平台侧落地计划.md §一#14`：「网络边界即信任边界；层内不做 JWT 中间件，不做签名头/服务间 Token」；与 `docs/api-conventions.md §4.2` 冲突。
4. `docs/layer-replacement-guide.md §6.5` 待补清单中「嵌入非语义向量」「检索策略不可调」「校验仅格式级」已在代码实装（`L1EmbeddingProvider`/`HashEmbeddingProvider`、`SearchOptions` + `/v1/rerank`、`NLIVerifier` 默认 `nli` + `BudgetedContext`；仅 embedding 生产默认仍走哈希兜底取决于 `AICODING_EMBEDDING_MODE`）；文档未同步；且同内容在 `L4/.../kernel-profile-architecture.md §4`、`docs/architecture-audit.md`、`docs/plans/2026-12-27-分层架构转微服务架构方案.md §6/Phase 4` 四处同源副本，口径已漂移。
5. `docs/api-conventions.md §0` 与 §1.4 冲突：§0 声明 SSE 帧为 `data: {...}\n\n` + `data: [DONE]`，§1.4 又写 SSE 帧使用统一包络 `{"code":0,...}`；实际代码 L1/L4 SSE 帧多为裸业务事件。§7 说 client.ts「过渡期双兼容」，代码 `unwrapSuccess` 对非包络直通，但对 `code !== 0` 会抛错——若后端返回裸 `{"code":40001,...}` 会误判。
6. `docs/api-conventions.md §0.1` 声称「统一前缀 `/api/v1/`（网关侧）」，实际网关路由是 `/api/l1/**`、`/api/l4/**` 等，不存在 `/api/v1/**`；同时 `docs/api-inventory.md §2` 的 L1 路径数为 17（实际 23 operation / 17 path），Java 19（实际 19 path/23 op），admin 82 端点声明需重新核对。
7. `docs/api-inventory.md §1` 说 L0「无鉴权（本地）」，实际 `docker-compose.app.yml` 未部署 L0，`application.yml` 中 l0 路由指向 `http://host.docker.internal.invalid:8000`（不可达占位）。
8. 断链 3 处：`L4-application-knowledge/README.md -> LICENSE`、`-> web/`、`docs/adr/0003-...md -> api-contract-design.md`（应在 `docs/frontend/` 下）。
9. `docs/api-conventions.md §3`：「L1 OpenAI 兼容数据面保留 OpenAI 错误体于 data 之外时须同时输出 §1.3 包络字段（双写过渡期）」；实际 `gateway/api/openai.py` 返回 OpenAI 原生 `{"error":...}`，无双写；统一错误码表也未在 L1 数据面生效。

### D7 Trace / 存储 / 审计的替换不彻底（中）
- `deploy/.env.example:20-21` 默认 `AICODING_TRACE_BACKEND=file` / `AICODING_STORAGE_BACKEND=local`，`scripts/up.sh:21` 默认 `file`，`.run/env.sh:2` 却是 `db`；`docker-compose.app.yml` **没有给 L1–L5 传 `AICODING_TRACE_BACKEND` / `AICODING_STORAGE_BACKEND` / `AICODING_TRACE_DB_URL` / `AICODING_STORAGE_URL` / `AICODING_AUDIT_ENABLED` / `AICODING_AUDIT_URL`**。compose 形态下各层仍写本地 JSONL 到容器文件系统，运维代理与 trace-service 读 PG `traces.spans` → 链路断裂；审计由 `platform_bridge/audit_client.py:19` 默认关闭且直连 `127.0.0.1:8660`、无 JWT/服务角色头（`AuditController.record` 要求 admin/operator/service），容器内不可达。
- `platform_bridge/trace_client.py:105` 在 psycopg 缺失时用 `docker exec ... psql` 拼 SQL 字符串兜底（虽有转义，但属脆弱路径，且容器内无 docker socket 时必失败）；`platform_bridge/storage_client.py` 直连 `127.0.0.1:8650` 且无 JWT/租户头，compose 容器内将连自己而非 storage-service。
- `scripts/smoke.sh:183` 直接读 `AICODING_TRACE_BACKEND` 判断，默认 file；`scripts/up.sh` 与 `start-all.sh` 与 `docker-compose.app.yml` 三套启动路径的 Trace/Storage 后端口径不一致。
- `platform.outbox` / `platform.dead_letter` / `platform.idempotency_keys` 三张表已在 `platform-services/migrations/V1__platform_schema.sql` 建好，但全仓库 Java/Python 代码中 **仅 `PlatformStatsController` 只读查询 outbox/dead_letter**，没有任何投递器/消费端/幂等键写入逻辑；文档宣称的「本地事务 + Outbox + RabbitMQ 幂等消费」仅停留在 DDL 与监控卡片层面。
- `platform_bridge/audit_client.py` 推 audit 事件时是否带网关鉴权/对象级租户需确认；Java `AuditController.record` 要求 role admin/operator/service。

### D8 网关鉴权与限流头实现偏差（中）
- `IdentityHeaderFilter.java:43-44,76-78`：`X-RateLimit-Limit` 写的是 `burstCapacity` 而非 `replenishRate`；`X-RateLimit-Remaining` 是常量 `burstCapacity - 1` 或 `burstCapacity`，与真实 Redis 令牌桶完全无关。实际限流由 `RequestRateLimiter` 做（返回 429 时 Spring 默认空体，无统一错误包络、无 `Retry-After`）。规范 §3/§5 与 inventory §3 声称 429 带 `Retry-After` + `X-RateLimit-*`，实现不符。
- `IdentityHeaderFilter.java:48`：`isDataPlane = path.startsWith("/v1/")` 时若带 `sk-aic-` 前缀就放行，仅做前缀字符串判断，不校验 Key 是否有效（由 L1 校验），且网关此时不注入身份头；`/api/l1/**`（前端实际使用的 L1 数据面路径）不在 `isDataPlane` 中，但网关对 `/api/l1/**` 要求 JWT（前端登录态有 JWT，L1 又按 `AICODING_L1_JWT_SECRET` 验签映射虚拟 Key，绕过 L1 Key 配额账本）。`/v1/**` 与 `/api/l1/**` 两条数据面鉴权口径不一致。
- `IdentityHeaderFilter.java:60` 401 响应体缺失 `X-Trace-Id` 头（`trace_id` 字段写死在 JSON 里，与响应头不一致），且跳过 `X-Trace-Id` 生成。
- `application.yml` 注释「修复重复 `l1` 路由」但实际仍有 `l1-data`(`/v1/**`) 与 `l1-data-ext`(`/api/l1/**`) 两条；`l1-admin` 用 `SetRequestHeader` 注入管理令牌，若前端仍可直连 `/api/l1/v1/...` 走 `l1-data-ext` 则管理面隔离依赖路径前缀严格性。

### D9 前端契约细节（中低）
- `client.ts` `streamSSE` 只 `JSON.parse(data)` 后直接 `handlers.onEvent(...)`，**没有解包 SSE 帧中的统一包络**（`docs/api-conventions.md §7` 要求「并解析 SSE 帧内包络」）；而 L4 `routes_tasks.py` 的 SSE 事件是否包络需与 §0/§1.4 先统一口径。
- `client.ts` `tryRefreshToken` 用动态 `import("@/shared/auth")` 且 `apiRequest` 重试递归时传 `{...options, token: refreshed}`，但 `options.headers` 若已含 `Authorization` 会覆盖新 token；`streamText` 401 刷新后同样未清理旧 header 中可能存在的 Authorization。
- `admin/src/modules/workspace/api.ts` 与 `admin/src/modules/workspace/api/workspace.api.ts` 两套消费面并存（`docs/frontend/api-contract-design.md` 已登记为重复），MCA-Vue3 架构门禁未拦住。
- `admin/src/shared/api/client.ts` 的 `PROTOCOL_NATIVE_PREFIXES` 与后端 `envelope.py` 手工同步，无单一真相源；`admin/tests/contract/api-contract.test.ts` 用正则硬编码 5 条路径做一致性测试，新增路径需改测试。
- `admin/src/host/api/platform.api.ts` 的 `probe` 直接 `fetch(url)`，绕过架构门禁对 view/composable 的检查（实际在 api 层，可接受但需注意不受 client.ts 超时/错误归一保护）。

### D10 规范缺失项（协议与规范补全）
1. **内部服务间鉴权协议**：L3 → L4 `/internal/orchestration/tasks/*` 目前无令牌校验（仅靠网络隔离），`docs/api-conventions.md §4.2` 写了「内部令牌 + 网络隔离」，代码未实现，且 `docs/api-inventory.md` 未登记内部端点的鉴权级别。
2. **W3C Trace Context**：`docs/api-conventions.md §4.1` 写「W3C `traceparent` 兼容可选」，但网关、Python 层、Java 层均只处理 `X-Trace-Id`/`X-Span-Id`/`X-Parent-Span-Id`，未实现 `traceparent` 解析/回写；契约未定稿。
3. **SSE 协议统一规范**：`docs/api-conventions.md §0/§1.4`、`L4/docs/reference/sse-protocol.md` 与 `client.ts` 三处口径不一；缺心跳、重连 `Last-Event-ID`、断线续传、错误帧、超时与 `Cache-Control` 的具体契约。
4. **错误码落地校验**：`docs/api-error-codes.md` 中 `40001 = MALFORMED_JSON` 与 `docs/api-conventions.md §3` 表「40001 = INVALID_ARGUMENT」矛盾；`platform_bridge/envelope.py:ERROR_CODES` 与 `docs/api-error-codes.md` 一致，但规范正文表矛盾；Java `ApiErrorResponse` 需核对码表完整一致。
5. **API 版本与弃用**：`docs/api-inventory.md §4` 约定 `Deprecation`/`Sunset` 头与 `--base` 破坏性变更门禁，代码无任何 `Deprecation`/`Sunset` 输出，`check-api-contracts.py --base` 只查路径与方法删除（不查字段/状态码/参数破坏性变更）。
6. **分页契约**：规范 §1.2 要求 `items/total/limit/cursor/has_more`，实际 L1/L2/L3/L4 列表多为 `keys`/`runs`/`workflows`/`spaces`/`tasks` 等各自定义，Java `PageData` 是否统一按 `items` 需抽查；前端 `usePagination.ts` 与后端游标分页对接是否一致需核对。
7. **命名与时间格式**：规范 §2.1/§2.3 要求 snake_case 与 RFC3339 UTC `...Z`，Java `jdbc.queryForList` 返回 `java.sql.Timestamp` 序列化为 `...+00:00`（`PlatformWebConfig` 是否注册了 Instant 序列化需核对）。
8. **OpenAPI 作为真相源**：目前 6 份 JSON 是「事后手工/脚本生成快照」，非从运行中的代码自动生成并做 CI 比对；Java 无 springdoc，L5 静态手写；无法保证代码变更触发契约漂移失败。
9. **安全响应头与通用头**：缺 `X-Content-Type-Options`、`Cache-Control: private, no-store`（含用户数据 GET）、`X-Request-Id`（规范 §5 要求但代码只有 `X-Trace-Id`）的统一注入规范与实现。
10. **测试策略**：`scripts/test-all.sh` 跑 L0–L5，但不含 Java `mvn test` 与 admin `npm run test`；新加的契约门禁未接入 `test-all.sh`；CI 工作流 paths 过滤未覆盖所有层。

## 3. 各层替换是否仍有问题（对照 `docs/layer-replacement-guide.md`）

- **L0 → vLLM/SGLang/Ollama**：契约 `/v1/*` 已覆盖 chat/embeddings/rerank/count_tokens/models，但 `PROTOCOL_NATIVE_PREFIXES` 是全局白名单且无层维度（D2）；替换说明 §2 未提 L0 的 `/admin/metrics` 与 `AICODING_TRACE_BACKEND=db` 契约，也没提 `X-Parent-Span-Id` 透传、`X-Trace-Id` 回写、OpenAI 错误体格式。
- **L1 → LiteLLM/One API**：§3 要求新网关回传 `X-Cost-Usd` 并兼容 `/admin/traces*`；实际上 admin 已可直接用 `trace-service`（`/api/traces/**`），§3 的「必须补兼容面」已过时。同时 §3 忽略了 L1 的数据面 JWT 虚拟 Key 机制（`gateway/core/auth.py`）、Anthropic 后端适配、渠道 CRUD 与 extra_headers——替换后 `AICODING_GATEWAY_KEY` 与 JWT 双模式契约都要重写。
- **L2 → Agents SDK/LangGraph**：§4 称「L3/L4/L5 只认 `POST /v1/runs` 与 `GET /v1/runs*`」，但 L3/L4/L5 还依赖 `POST /v1/runs/{id}/cancel`（L4 `cancel_task`）、`GET /admin/mcp/tools`、`POST /admin/mcp/tools/{server}/{tool}/probe`（admin L2 MCP 页）、`async_mode=true`（代码支持），替换清单漏掉这些端点。
- **L3 → Temporal/Airflow**：§5 说唯一改动点是 `L4/app_server/core/orchestrator/`，但 L5 `runner/targets/workflow.py` 也直连 L3，且 L3 的 `POST /v1/runs/{id}/approvals/{step_id}`、`/timeline`、`/export`、`/resume`、`/cancel`、`/schedules/*` 都是 admin 与 L4 直接消费的契约；适配层清单不完整。
- **L4 组件替换**：§6.5 的「待补 P1/P2 缺口」实际已实装，文档未同步；§6.3 表格仍写「哈希向量」「本地 256 维」「无 rerank」「无预算」等过时描述；四处同源副本需统一。
- **L5 → Promptfoo/Ragas**：L5 报表服务是标准库 HTTP + 自定义包络，OpenAPI 无响应 schema；替换需实现 `/reports`、`/baseline/diff`、`/baseline/promote` 的精确包络与 `Diff` 结构，未在 §7 列出。
- **横切替换（Trace/Storage/Admin）**：§8 仍写「6 层各自写共享 JSONL、L1 `/admin/traces` 读文件」，而代码已有 `trace-service`/`storage-service`/`AICODING_TRACE_BACKEND=db`，但 compose 未开启（D7）；替换说明与部署现实脱节。
- **鉴权边界（横切）**：§9「不引入额外鉴权」与 `docs/api-conventions.md §4.2` 正面冲突，替换决策前必须先定稿唯一口径（见 D3、D6#2/#3）。

## 4. 文档整理/合并/归档建议（基于重复与冲突证据）

- 归档：`reports/backend-api-conventions-audit.md` 与 `.planning/2026-12-28-backend-api-conventions-audit/findings-research.md` 是同一轮审计的过程稿；`docs/plans/2026-12-27-分层架构转微服务架构方案.md`（v3 方案）与 `2026-12-28-微服务平台侧落地计划.md`（v3 落地）大部分重叠，且后者修正了前者（Trace 直写 PG 而非 OTLP、SeaweedFS 而非 MinIO），应合并为一篇「目标架构 + 已落地状态」并归档旧版。
- 合并：`reports/unified-api-governance-plan.md`（v4）与 `docs/api-conventions.md`、`docs/api-inventory.md` 存在大量重复表格；计划文档中「剩余问题」已全部标记完成但实际未落地（D1/D3/D4/D5），应改为「已完成/未落地」双栏或直接并入规范。
- 单一真相源：分层契约矩阵、协议原生路径清单、错误码表、Trace/存储后端开关、鉴权边界、L4 内核能力清单各只保留一份主文档，其它位置只放链接。
- 断链修复 3 处；`L4-application-knowledge/docs/eval/eval-report.md` 与 `docs/eval/l1/eval-report.md` 同名副本需标注或归档。
