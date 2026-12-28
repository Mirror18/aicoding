# Progress Log

## 2026-12-28 — 计划制定（未改业务代码）
- 盘点 `admin/` 前端结构：`src/` 14,345 行、约 30 个可达页面、18 个一级菜单；MCA-Vue3 四层规范见 `docs/adr/0002`。
- 核对网关路由 `platform-services/api-gateway/src/main/resources/application.yml` 与 `admin/src/shared/api/moduleClient.ts`。
- 静态审计确认架构守护脚本 `admin/scripts/check-architecture.mjs` 仅覆盖 `modules/`、字符串匹配，且前端无任何测试框架。
- 记录 12 条可复现静态问题（F1–F12）至 `findings.md`。
- 建立 5 阶段计划 `task_plan.md` 并通过格式校验。

## 2026-12-28 — Phase 1 能力清单与接口契约基线
- 新增 `admin/scripts/discover.mjs`：静态提取 33 个页面 + 72 处端点声明，在线导出 L1–L4 OpenAPI 快照。
- 产出 `docs/frontend/capability-checklist.md`、`frontend-api-inventory.json`、`openapi-snapshot.json`、`api-contract-design.md`。

## 2026-12-28 — Phase 2 简洁架构落地
- 升级 `check-architecture.mjs` 为 TypeScript AST 级校验并覆盖 `host/`；新发现 30 处违规（原脚本漏报 15 处）。
- 新增 `src/host/api/platform.api.ts` 统一宿主平台端口；6 个 host 视图与 3 个模块文件全部改为经 API 端口访问。
- 修复 `ServiceDirectoryView.vue` 硬编码路由；`client.ts` 统一 401 refresh + 超时覆盖 `apiRequest`/`streamSSE`/`streamText`。
- 补简洁架构样例：`domain/status.entity.ts`、`api/run.adapter.ts`、`api/run.port.ts`；补 `env.d.ts` 与 `.env.example`。
- `npm run build` / `check:arch` 通过，0 架构违规。

## 2026-12-28 — Phase 3 自动化测试体系
- 引入 Vitest 2.1.9 + Playwright Core 1.49.0；固化 `discover`/`test`/`check:arch`/`test:e2e`/`test:e2e:strict`/`check:all`。
- `tests/contract/api-contract.test.ts`（7 用例）与 `tests/unit/domain-and-adapter.test.ts`（5 用例）全部通过。
- `tests/e2e/run.mjs` 遍历 34 页面并采集 pageerror/console.error/HTTP≥400/空白渲染/交互；输出 `reports/frontend-issues.json` 与 `.md`。

## 2026-12-28 — Phase 4/5 修复与交付
- 按报告修复：`useRuns.ts` 未捕获 401 pageerror；`trace-service` PgArray Jackson 500 + `TracesView` 未知查询参数；`usePlayground` 401 刷屏。
- E2E 默认模式：0 blocker / 0 major / 28 minor（体积债）/ 83 environment。
- 严格模式（`--auth --strict`）：6 blocker / 6 major 均来自环境依赖（L0 未部署、L1 数据面 Key、dev server 未开 `VITE_AUTH_ENABLED`）。
- 新增 `.github/workflows/admin-frontend.yml` CI；更新 `admin/README.md` 与 `reports/frontend-quality-baseline.md`。

## 2026-12-28 — ADR 0003 渐进重构 + L1 数据面 JWT 兼容
- 根因定位：网关 `/api/l1/**` 的 `SetRequestHeader=Authorization` 覆写登录 JWT 为管理令牌，导致数据面收不到 JWT。
- 网关拆分为 `l1-admin`（`/api/l1/admin/**` 注入管理令牌）与 `l1`（`/api/l1/**` 透传 JWT）。
- L1 `core/auth.py` 增 `parse_jwt_claims` 与 `verify_key(..., jwt_secret)`：兼容平台 HS256 JWT，映射虚拟 `ApiKeyRecord` 不落库；`config.py` 增 `AICODING_L1_JWT_SECRET`；`docker-compose.app.yml` 共享 `AICODING_JWT_SECRET`。
- 新增 `tests/unit/test_jwt_dataplane.py`（4 passed）；L1 全量单测 30 passed。
- ADR 0003 首批 6 个 host 视图下沉 UseCase/子组件：AuditView 184→58、StorageView 195→70、UsersView 251→133、OperationsView 241→154、TracesView 318→174、TopologyView 316→199；体积警告 28→26，架构门禁 0 违规。
- 验证：`npm run build` / `check:all` 通过（0 blocker/0 major）；`test:e2e:strict` 中 `/workspace/playground` 401 消失，仅余 L0 未部署与 dev server `VITE_AUTH_ENABLED` 环境依赖。
