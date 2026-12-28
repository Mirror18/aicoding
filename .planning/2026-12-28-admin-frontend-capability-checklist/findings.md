# Findings: admin 前端能力清单与系统测试设计

> 日期：2026-12-28（基于当前工作区代码静态盘点，未运行浏览器/服务）

## 1. 现状盘点

- 前端工程：`admin/`（Vue 3 + Vite + TS + Tailwind + Pinia），14,345 行 TS/Vue，约 120 个源文件。
- 路由：`host/router/index.ts` + `host/router/manifest.ts` 共 18 个一级菜单 + 各层子页；
  实际可达页面 ≈ 30 个（host 10 个 + 工作区 4 个 + L0 2 + L1 4 + L2 3 + L3 4 + L4 3 + L5 2 + auth 2）。
- 架构文档：`docs/adr/0002-前端架构分层与工程解耦选型.md`（MCA-Vue3 四层：View → Composable → Domain → Adapter）；
  守护脚本 `admin/scripts/check-architecture.mjs` 已接入 `npm run build`。
- 网关：`platform-services/api-gateway/src/main/resources/application.yml`；
  平台类走 `/api/{auth,traces,storage,audit,platform,ops}/**`，L0–L5 走 `/api/l0..l5/**`（l1-admin 由网关 SetRequestHeader 注入 admin token）。
- 测试基础设施：**前端无任何单测/组件测/E2E 测试框架**（`admin/package.json` 仅 dev/build/preview/check:arch）；
  后端 `docs/testing.md` 有完整 pytest 金字塔，前端缺失。
- 历史验证：`docs/reports/2026-12-27-T5-...md` 与 commit `90618ec` 记录过 Playwright 一次性遍历，但无固化脚本/清单。

## 2. 静态审计已发现的具体问题（可复现证据）

| # | 问题 | 证据 |
|---|---|---|
| F1 | `VITE_AUTH_ENABLED` 未声明在 `env.d.ts`，且无 `.env.example` | `env.d.ts` 仅声明 `VITE_STANDALONE_LAYER`；`host/router/index.ts:65` 读取 `VITE_AUTH_ENABLED === "true"` |
| F2 | 架构守护脚本只覆盖 `modules/`，对 `host/` 零约束 | `check-architecture.mjs:21` `walk(path.join(ROOT, "modules"))`；`host/views/UsersView.vue:71` 等直接 `apiRequest`/`fetch`/`authFetch` |
| F3 | 守护脚本 4 条规则全是字符串匹配，存在绕过与盲区 | 只查 `from "vue"` 精确串、只查 `apiRequest(` 等 4 个函数名；`useMcpTools.ts` 直接 import `apiRequest` 并调用，`McpTools.vue` import `errorMessage` from `@/shared/api/client` 未被拦截；`domain/` 未禁止 import `@/modules/*`、`pinia` 只查双引号 |
| F4 | 模块内存在新旧两套 API 实现并存 | `src/modules/workspace/api.ts`（309 行，commit 90618ec 全量切网关时同步改过）与 `src/modules/workspace/api/workspace.api.ts` 并存；`host/stores/env.ts`、`host/stores/ui.ts`、`host/router/routes.config.ts` 均为兼容重导出 |
| F5 | L1 管理面与数据面鉴权口径历史不一致 | 记忆与 commit 90618ec：网关 `/api/l1/**` 注入 admin token，数据面 `/v1/**` 路由走另一条；需运行时核对 `/api/l1` / `/v1` / `/api/l0` 的实际行为 |
| F6 | L0 网关占位路由指向不可达地址 | `application.yml` `l0` uri = `http://host.docker.internal.invalid:8000`；commit 90618ec 明确「L0 未部署，前端正确显示离线」 |
| F7 | 错误归一在视图层散落 | `useMcpTools.ts`、`McpTools.vue`、`useChannelManagement.ts` 等直接 import `errorMessage` from `@/shared/api/client`；`client.ts` 存在但 `api/` 层几乎无 `*.dto.ts` / `*.adapter.ts`（全仓仅 `channel.adapter.ts` 与 `l3.adapter.ts`） |
| F8 | 页面体积与分层达标度参差 | `workspace/store.ts` 471 行、`host/App.vue` 357 行、`TopologyView.vue` 315 行、`Channels.vue` 312 行、`workspace/api.ts` 309 行；ADR 要求 views < 80 行，多数未达标 |
| F9 | 401/刷新/登出链路分散在多处 | `client.ts` 401 动态 import `refreshAuth()`；`auth.ts` `authFetch`/`getAccessToken` 另做刷新；`logout()` 用 `window.location.href`；`streamSSE` 完全不做 401 刷新与超时 |
| F10 | 路由 guard 仅在 `VITE_AUTH_ENABLED === "true"` 时生效 | 默认（无 env 文件）不启用登录守卫，未登录用户可直访全部页面，随后请求 401 |
| F11 | 网关 `l1` 路由 `/v1/**` 无 `/api/l1` 兼容 | 与 `moduleClient.ts` 的 `GATEWAY_PATH_PREFIX` 约定需对照核实；`workspace/api.ts` 中 `getBaseUrl()` 与 `getPath()` 的实现是另一套前缀拼接逻辑 |
| F12 | 大文件与产物混在仓库中 | `admin/dist/` 已提交/存在构建产物，`admin/package-lock.json` 与 `pnpm-lock.yaml` 并存 |

## 3. 用户诉求拆解

1. **前端能力清单**：把「页面 × 功能 × 接口 × 状态 × 权限 × 分层」做成可勾选矩阵，作为验收基线。
2. **按清单做系统测试**：不等人工逐页点开，自动化覆盖全部路由/页面/交互/接口，输出「问题清单」而不是靠肉眼。
3. **设计参考**：接口设计文档（OpenAPI/契约）+ 前端分层后的简洁架构落地方式（用例/端口/适配器如何组织）。
4. **先罗列计划**：本轮只交付计划与清单设计，不直接改代码。

## 4. 关键设计判断

- **测试分层要对齐 MCA-Vue3**：Domain 纯函数单测 → Adapter 契约测（DTO 快照 + OpenAPI 校验）→ Composable 用例测（mock 端口）→ 页面 E2E（Playwright 遍历 + 交互断言 + 控制台/网络错误采集）。
- **自动化发现「页面上一堆问题」的核心手段**：
  1. 路由全量遍历 + `pageerror` / `console.error` / HTTP ≥400 采集（把 commit 90618ec 的一次性 Playwright 脚本固化成 CI 可跑的矩阵）；
  2. 接口契约校验：从各层 FastAPI `/openapi.json` + 平台服务 OpenAPI 生成契约基线，前端所有 `api/*` 端点逐一比对，提前发现 404 / 字段漂移；
  3. 架构边界守护升级：从字符串匹配改为 AST 级 import 图校验，并覆盖 `host/`；
  4. 静态质量清单：巨型组件、裸 fetch、模板内复杂表达式、无 loading/error/empty 态、硬编码 URL、死代码/重复实现。
- **接口设计文档**：以「后端 OpenAPI 自动导出为真相源 + 前端 API 清单为消费侧契约表」双轨，避免手写文档腐烂。
