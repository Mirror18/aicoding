# admin 前端接口契约设计（Phase 1 基线）

> 日期：2026-12-28 · 真相源：`docs/frontend/openapi-snapshot.json`（各层 FastAPI `/openapi.json` 在线导出）
> 消费侧清单：`docs/frontend/frontend-api-inventory.json`（`node scripts/discover.mjs --snapshot` 生成）
> 自动化校验：`npm run test:contract`

## 1. 契约分层与路由口径

| 运行模式 | 入口 | 路径规则 | 鉴权 |
|---|---|---|---|
| 微服务模式（默认） | `VITE_GATEWAY_URL` 或 `http://127.0.0.1:18088` | `/api/{l0..l5}/<后端原路径>`；平台类 `/api/{auth,traces,storage,audit,platform,ops}/...` | 登录 JWT（`Authorization: Bearer <access_token>`）；`l1-admin` 由网关 `SetRequestHeader` 注入 L1 管理令牌 |
| standalone（单模块直连） | `src/shared/stores/env.ts` 的 endpoints | 直连 `<layer_base>/<后端原路径>` | `credentials.credentials[layer]`（L1 为 `admin_token` 或 `sk-aic-*`） |
| 数据面直连（workspace Playground） | 网关 `/api/l0`、`/api/l1` 或直连 | `/v1/models`、`/v1/chat/completions`（SSE） | 网关模式走登录 JWT；standalone 走对应层凭据 |

网关实际路由见 `platform-services/api-gateway/src/main/resources/application.yml`：

- `l1` 数据面路由 `Path=/v1/**`（无 `/api/l1` 前缀），`l1-admin` 管理面 `Path=/api/l1/**`；
- `l0` 占位路由指向 `host.docker.internal.invalid:8000`（当前未部署，前端拓扑正确显示离线）；
- `ops` 过滤 `RewritePath=/api/ops/(?<segment>.*), /ops/${segment}`；
- `auth` 过滤 `StripPrefix=1`，故前端 `/auth/api/login` → auth-service `/api/login`。

## 2. 统一错误契约

`apiRequest` 归一为 `ApiError(status, message, code, payload)`，兼容两种后端格式：

```json
{ "error": { "message": "...", "code": "..." } }
{ "detail": { "message": "...", "code": "..." } }
```

- 408 超时（默认 30s，长任务端点显式 120–300s）；0 `network_error`；其余按 HTTP 状态码。
- 401：`client.ts` 先尝试 `/auth/api/refresh` 单次轮换，仍失败才清登录态跳 `/login?redirect=...`；
  `streamSSE` / `streamText` **当前无 401 刷新与超时处理**（待 Phase 2 补齐）。
- 4xx/5xx 统一由 Composable 捕获并转 `errorMessage(err)` 交 View 展示；View 禁止裸 try/catch 网络请求。

## 3. 接口契约表（前端端点 ↔ 后端 OpenAPI）

由 `tests/contract/api-contract.test.ts` 自动比对；下表为当前快照的汇总（L0–L5 共 65 个 OpenAPI 路径，前端声明 82 处）。

| 层 | OpenAPI 路径数 | 前端声明数 | 契约状态 |
|---|---:|---:|---|
| L0 | 未部署（`GET /v1/models`、`/admin/metrics` 按后端源码约定） | 2 | 离线，仅探活 |
| L1 | 17 | 9 | 一致 |
| L2 | 6 | 5 | 一致 |
| L3 | 16 | 13 | 一致 |
| L4 | 26 | 27（含 `workspace/api.ts` 重复实现） | 一致，存在重复消费面 |
| L5 | 无 OpenAPI（原生 HTTP server，报告/基线文件 API） | 5 | 手工契约 |
| 平台（auth/trace/storage/audit/ops） | 独立 Spring Boot 服务 | 15 | 网关路径约定 |

精确逐条比对结果见 `reports/frontend-issues.json` 的 `contract` 段。

## 4. 端口与适配器约定（Phase 2 落地）

```
View (.vue)  ──▶ Composable (UseCase) ──▶ Domain (Entity / 纯规则)
                         │
                         ▼ (依赖倒置)
                   api/*.port.ts  ◀── api/*.api.ts + *.adapter.ts
                                        │
                                        ▼
                       shared/api/moduleClient.ts (网关/standalone 路由 + token)
                                        │
                                        ▼
                       shared/api/client.ts (HTTP / SSE / 超时 / 错误归一)
```

- **Port**：声明用例所需的语义方法（如 `listRuns(query): Promise<RunEntity[]>`），不出现 URL 或 DTO。
- **Adapter**：`api/*.api.ts` 持有 `createModuleApi(key)`；`*.adapter.ts` 将后端 DTO 清洗为领域实体，隔离空值与脏枚举。
- **UseCase**：`composables/` 只依赖 Port + Domain，持有 `loading/error/empty` 三态，可脱离浏览器单测。
- **禁止**：View 直接 `apiRequest`/`fetch`；Composable 直接消费后端 DTO；Domain import `vue`/`pinia`/网络库。

## 5. 分页、幂等与流式约定

- 分页：`usePagination` 共享钩子（页码/每页条数）；审计/Trace 用游标分页（`cursor` 为末条 id，首页返 `total`）。
- 幂等：创建类 POST 无客户端幂等键；审批/取消/续跑等状态变更须后端状态机保证幂等，前端禁用重复提交由 Composable 的 `loading` 守卫。
- SSE：`data: {...}\n\n` 与 `data: [DONE]`；`streamSSE` 负责断流兜底 `onDone`；需在 Phase 2 补 401 刷新、超时与 AbortController 清理。

## 6. 契约漂移处理

新增/修改后端接口时：
1. `node scripts/discover.mjs --snapshot` 刷新能力清单与 OpenAPI 快照；
2. `npm run test:contract` 校验前端端点均在后端契约中存在；
3. 快照与清单随代码提交，CI 拒绝未同步的漂移。
