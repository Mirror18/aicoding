> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

# admin 前端自动化问题报告（基线，2026-12-28）

> 由 `npm run test:e2e -- --auth` 生成 · 机器可读版见 [`frontend-issues.json`](frontend-issues.json)（当时产物，现行见 [`../../reports/frontend-issues.json`](../../reports/frontend-issues.json)）
> 能力清单：[`docs/frontend/capability-checklist.md`](../frontend/capability-checklist.md)
> 契约设计：[`docs/frontend/api-contract-design.md`](api-contract-design.md)

## 1. 本次发现并修复的问题

| # | 问题 | 根因 | 修复 |
|---|---|---|---|
| 1 | 架构守护脚本仅覆盖 `modules/`、字符串匹配，漏报 15 处违规 | `check-architecture.mjs` 只遍历 `modules/` 且用 `includes` 匹配 | 升级为 TypeScript AST 解析，覆盖 `host/` + `modules/`，新增 composable 端口约束；新发现 30 处并全部修复至 0 |
| 2 | `host/views` 6 个页面裸调 `apiRequest`/`fetch`/`authFetch` | 缺少宿主平台 API 适配器 | 新增 `src/host/api/platform.api.ts`（Ports & Adapters 第 4 层），6 页全部改走端口 |
| 3 | `useMcpTools` / `useChannelManagement` / `McpTools.vue` 绕过 api 端口 | 直接 import `@/shared/api/client` 与 `stores/env` | DTO/类型下沉到 `l2.api.ts`，请求统一经 `l2Api.raw` / `l1Api.raw` |
| 4 | `ServiceDirectoryView.vue` 硬编码路由 `/workspace/rag`、`/l1` | 未使用 `RouteNames` | 改走 `RouteNames.WORKSPACE_RAG` / `CONSOLE_L1` |
| 5 | `/l3` 未登录时 `pageerror: HTTP 401`（未捕获 Promise） | `useRuns.ts:loadWorkflows()` 缺 try/catch | 补错误捕获并写入 `error` 状态 |
| 6 | `/traces` 页面 HTTP 500 | `trace-service` 的 `ARRAY_AGG(DISTINCT layer)` 返回 `PgArray`，Jackson 序列化穿透 JDBC 连接图；且前端传了后端不支持的 `offset/trace_id/status/kind` | 后端 `TraceController.list` 显式转 `List<String>`；前端只发送 `limit/layer`，其余条件前端过滤 |
| 7 | `/workspace/playground` 反复 401 刷屏 | 模型列表加载失败静默吞异常，目标端点要求 L1 数据面 `sk-aic-` Key | 失败时展示可见错误提示并回退默认模型 |
| 8 | `streamSSE`/`streamText` 无 401 刷新与超时 | 仅 `apiRequest` 有 401 处理 | 统一抽取 `tryRefreshToken()`，三个传输入口均支持 401 单次轮换与超时归一 |
| 9 | `VITE_AUTH_ENABLED` 未声明 | `env.d.ts` 仅声明 `VITE_STANDALONE_LAYER` | 补 `VITE_AUTH_ENABLED`/`VITE_GATEWAY_URL` 声明与 `.env.example` |

## 2. 环境依赖阻断（`--strict` 模式可见）

严格模式 `npm run test:e2e:strict`（`--auth --strict`）报告 6 blocker / 6 major，全部来自当前运行环境的两项外部条件，非前端代码缺陷：

| 条件 | 影响页面 | 说明 |
|---|---|---|
| L0 推理引擎未部署，网关 `l0` 占位指向 `host.docker.internal.invalid:8000` | `/`、`/l0`、`/l0/playground`、`/#drawer` | 网关返回 500；前端拓扑已正确显示 offline |
| ~~L1 数据面 `/v1/models` 要求 `sk-aic-` API Key，登录 JWT 不适用~~ | ~~`/workspace/playground`~~ | ✅ 已修复（见 ADR 0003）：网关 `l1` 路由透传登录 JWT，L1 按 `AICODING_L1_JWT_SECRET` 兼容校验，Playground 401 消失 |
| 开发服务器未设置 `VITE_AUTH_ENABLED=true` | `/users#rbac` | 未登录直访 `/users` 不跳 `/login`（守卫默认关闭） |

## 3. 质量债（28 条 minor）

ADR 0002 建议 view < 80 行，当前 28 个视图超限（最大 `host/App.vue` 357 行、`TopologyView.vue` 316 行、`Channels.vue` 313 行）；属于渐进重构债，不阻断构建。

## 4. 回归命令

```bash
cd admin
npm run discover          # 刷新能力清单 + OpenAPI 快照
npm run test              # 契约 + Domain/Adapter 单测（12 passed）
npm run check:arch        # AST 架构门禁（0 违规）
npm run test:e2e -- --auth # 全路由矩阵（0 blocker / 0 major）
npm run test:e2e:strict    # 严格模式（含环境依赖，用于 CI 全量暴露）
npm run check:all         # 类型 + 单测 + 架构 + E2E 一条龙
```

## 5. ADR 0003 渐进重构（2026-12-28 追加）

- 决策与批次：[`docs/adr/0003-渐进式视图瘦身与鉴权口径统一.md`](../adr/0003-渐进式视图瘦身与鉴权口径统一.md)
- 首批 6 个 host 视图下沉 UseCase/子组件，体积警告 28 → 26；架构门禁 0 违规，E2E 0 blocker/0 major。
- L1 数据面 JWT 兼容后，`npm run test:e2e:strict` 中 `/workspace/playground` 401 已消失；剩余严格模式阻断仅来自 L0 未部署与 dev server 未开 `VITE_AUTH_ENABLED=true`。
