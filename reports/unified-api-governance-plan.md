> **历史审计，已归档（2026-12-28）**：当时以「逐层包络化 + 层内鉴权」为方向；现行口径为
> 「`api-gateway` 统一鉴权与入参/出参规范化 + Nacos 统一配置 + 各层保持原生可替换契约」，见 [`../docs/api-conventions.md`](../docs/api-conventions.md)。

# 全项目统一契约与分层治理计划（v4）

> 日期：2026-12-28 · 本计划是**整个项目（后端各层 + 前端 admin）的统一规则与落地路线**
> 前置审计：`reports/backend-api-conventions-audit.md`、`.planning/2026-12-28-backend-api-conventions-audit/findings*.md`
> 目标：以「约定优先、分层解耦、统一契约」完成各层与前端的规范化管理，先清空当前剩余问题，再补全安全、契约与可观测。

---

## 一、核心原则（统一化管理，不是各层乱糟糟）

1. **分层各司其职，每层遵守同一套平台契约**：
   - **协议兼容层**（L0 推理引擎、L1 模型网关）：对外暴露 OpenAI 兼容协议，遵循协议原生格式（不套管理面包络），但**统一入参校验、统一错误码、统一 trace 头、统一鉴权/限流/日志**。
   - **平台服务与业务层**（Java 5 服务、L2 Agent、L3 工作流、L4 应用与知识、L5 评测报表、admin 前端）：统一入参校验、**统一出参包络**、统一分页、统一错误码、统一鉴权与租户隔离。
2. **契约是前后端共同真相源**：`docs/api-conventions.md` + `docs/api-error-codes.md` + OpenAPI 3.1 聚合 + CI 门禁（lint / diff / schema 契约测试），任何层改动必须同步前端。
3. **前端与后端同步改造**：不是后端单方面定规则，而是 `admin/src/shared/api/client.ts` 作为唯一 HTTP 出口，统一解包、统一错误归一、统一鉴权刷新、统一 trace 展示；前端模块（host / l0–l5 / workspace）只消费解包后的业务数据。
4. **本地开发口径**：Docker 仅承载基础中间件（PostgreSQL / Redis / RabbitMQ / SeaweedFS / Nacos），L0–L5、Java 平台服务、admin 前端全部本地启动；鉴权开启后用 `scripts/issue-test-token.sh` 发放测试 Token。

---

## 二、当前全貌（各层现状与剩余问题）

| 层 | 入口数 | 契约现状 | 测试现状 | 剩余问题 |
|---|---:|---|---|---|
| platform-services（Java） | 5 服务 / 14 Controller | ✅ DTO+@Valid+包络+错误码+租户/角色校验+事务 | ✅ `mvn test` 4/4 | springdoc OpenAPI 聚合、Trace span、Prometheus 指标 |
| L1 模型网关 | 21 路由 | ⚠️ 协议原生 + 统一错误体 + trace 对齐；**包络豁免写在中间件里的临时判断** | ✅ 95 passed | 需在规范中明确协议层豁免边界、去掉临时 hack |
| L2 Agent | 6 路由 | ✅ 包络 + 错误码 + Pydantic | ⚠️ 161 passed / 10 failed | `aicoding-l2-` 容器前缀与 compose 服务 `aicoding-l2-agent` 冲突（假失败） |
| L3 工作流 | 16 路由 | ✅ 包络 + 全量 Pydantic | ✅ 221 passed | 出站 HTTP 工具 SSRF 防护 |
| L4 应用知识 | 26 路由 | ✅ 包络 + 错误码 + 客户端解包 | ✅ 104 passed | 爬虫 SSRF 防护 |
| L5 评测报表 | 7 路由 | ✅ 包络 + 错误码 | ✅ 97 passed | 静态 OpenAPI |
| admin 前端 | 146 源文件 / 82 端点声明 | ❌ `client.ts` 仍按旧裸 JSON 解析，未解包 | 见下 | **前后端契约未对齐**，是最大缺口 |
| platform_bridge | 公共库 | ✅ envelope / unwrap / auth / log_config | — | 审计告警、幂等与限流头工具 |

---

## 三、当前剩余问题（按「先清空」优先级）

### R1 规范口径与实现对齐（文档 + 中间件）
- `docs/api-conventions.md §0` 仍写「所有 HTTP 接口统一包络」，与「协议原生层豁免」冲突 → 改为**分层契约矩阵**（协议层原生 / 平台层包络）。
- `platform_bridge/envelope.py:246` 用 `"object" in raw and "choices" in raw` 临时豁免，脆弱 → 改为**显式路径前缀配置**（`PROTOCOL_NATIVE_PREFIXES = ("/v1/", "/openai/")`），由中间件按请求路径决定是否包络。

### R2 前端契约对齐（admin）—— 与后端同等重要
- `admin/src/shared/api/client.ts`：
  - `ApiError` 增加 `bizCode: number`、`traceId: string`；
  - `parseError` 从 `code` 整数 + `error.code` + `message` 提取；
  - 成功响应识别包络 `{"code":0,"message":"ok","data":...}` 自动解包；对 `/v1/chat/completions` 等协议原生路径直通；
  - 401 refresh 逻辑保留，SSE/文本流补超时与 AbortController 清理。
- `admin/tests/contract/api-contract.test.ts`：从「路径存在性」升级为**请求/响应 schema 契约校验**，并纳入 Java 平台服务。
- `admin` 单元测试与构建：`npm run test`、`npm run build`、`npm run check:arch` 全绿。

### R3 本地开发环境与 L2 测试隔离
- `L2-agent-runtime/agent_runtime/mcp/sandbox.py`：`CONTAINER_PREFIX = "aicoding-l2-"` 与本地 compose 服务 `aicoding-l2-agent` 冲突 → 改为测试沙箱独立前缀 `aicoding-l2-sbx-`，彻底隔离部署服务与临时沙箱容器；L2 10 个失败应全部转绿。

### R4 安全加固（P1-1）
- SSRF 拦截：L3 `tool_step.py`、L4 `crawler.py` 出站 URL 校验 scheme、DNS 解析后拒绝私网/环回/链路本地 IP、限制重定向与响应大小。
- `Idempotency-Key` 支持：创建类 POST（`/v1/runs`、`/v1/tasks`、`/api/storage/objects` 等）幂等键与冲突码 `40903 IDEMPOTENCY_CONFLICT`。
- 网关 `X-RateLimit-Limit/Remaining/Reset` 与 `Retry-After` 响应头。
- 审计写失败告警（Java 已完成；Python `platform_bridge/audit_client.py` 补齐）。

### R5 契约治理（P1-2）
- Java springdoc OpenAPI 聚合 + L5 静态 OpenAPI，统一输出到 `docs/openapi/*.yaml` 并刷新 `docs/frontend/openapi-snapshot.json`。
- CI 加 Spectral lint + openapi-diff 破坏性变更门禁 + schema 契约测试。
- `docs/api-inventory.md` 全项目 API 清单（路径、版本、鉴权级别、协议类型、弃用状态），`Deprecation`/`Sunset` 头支持。

### R6 体验与可观测（P2）
- GZip 压缩、ETag/304 条件请求、`fields` 部分响应。
- Java 平台服务 Trace span 落盘（补齐跨层链路断点）。
- API 使用量/错误率/延迟 Prometheus 指标。

---

## 四、执行顺序与验收

| 阶段 | 内容 | 验收 |
|---|---|---|
| **S1 清问题** | R1 口径对齐 + R3 沙箱前缀隔离 | L1/L2/L3/L4/L5 全绿；`docs/api-conventions.md` 与实现一致 |
| **S2 前后端契约** | R2 `client.ts` 解包 + 契约测试升级 | admin `npm run test`/`build`/`check:arch` 全绿；契约测试覆盖请求/响应 schema |
| **S3 安全** | R4 SSRF、幂等、限流头、审计告警 | 新增单测覆盖 SSRF 拒绝与幂等冲突 |
| **S4 治理** | R5 OpenAPI 聚合、lint/diff、API 清单 | CI 门禁通过，OpenAPI 覆盖 Java/L5 |
| **S5 可观测** | R6 GZip、ETag、Trace span、指标 | 跨层 trace 贯通，指标可查 |

**当前先执行 S1 + S2**，让「各层全貌 + 前后端统一契约」先完全闭环，再推 S3–S5。

---

## 五、本计划的决策记录

| 决策 | 结论 |
|---|---|
| 统一标准的范围 | 全项目 + 前端 admin，契约由 `docs/api-conventions.md` 统一定义 |
| 协议层包络 | L0/L1 OpenAI 兼容入口保持协议原生，不套管理面包络；其余层统一包络 |
| 统一化管理手段 | 入参校验 + 出参包络 + 错误码 + 分页 + 鉴权 + OpenAPI + CI 契约门禁 |
| 本地开发环境 | Docker 仅基础中间件，业务服务与前端本地启动；测试 Token 由本地登录发放 |
| 分层目的 | 各层职责单一、契约清晰、前后端可独立演进但契约一致 |
