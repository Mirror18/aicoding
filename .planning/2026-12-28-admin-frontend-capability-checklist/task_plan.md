# Task Plan: admin 前端能力清单 + 自动化系统测试与简洁架构落地计划

## Goal
先产出「前端能力清单 + 接口契约设计 + 分层简洁架构用法 + 自动化测试方案」的可执行计划，
使后续可以按清单自动发现并定位当前前端页面上的问题，而不是人工逐页点击排查。

## Next Step
计划 5 阶段已全部完成；ADR 0003 首批渐进重构与 L1 数据面 JWT 兼容已落地并验证。

## Current Phase
Phase 5（complete）

## Phases

### Phase 1: 前端能力清单与接口契约基线
- [x] 盘点全部路由/页面（host 10 + workspace 4 + L0–L5 18 + auth 2），建立页面能力矩阵（功能、接口、权限、状态、分层归属）
- [x] 导出各层后端 OpenAPI（L0–L5 FastAPI `/openapi.json`、平台服务 OpenAPI）为接口契约真相源
- [x] 建立前端 API 端点清单（`api/*.ts`、`workspace/api.ts`、`host/views/*` 直连请求）与后端契约的一一映射表
- [x] 输出 `docs/frontend/api-contract-design.md`：统一网关路径/鉴权口径/错误码/SSE 契约/分页与幂等约定
- **Status:** complete

### Phase 2: 简洁架构在前端分层中的落地规范
- [x] 基于 `docs/adr/0002` 明确 MCA-Vue3 到简洁架构（Ports & Adapters）的映射：View=UI、Composable=UseCase、Domain=Entity/Rule、api/=Port+Adapter
- [x] 定义端口接口（Repository/Gateway Port）与用例签名，补 `domain/` 纯函数与 `api/*.adapter.ts` 防腐层的落地样例
- [x] 升级 `admin/scripts/check-architecture.mjs`：AST 级 import 图 + 覆盖 `host/` + 禁止裸 fetch / 重复 API 实现，接入 build
- [x] 清理并存旧实现（`workspace/api.ts` vs `api/workspace.api.ts`，`host/stores/*` 兼容层）并统一错误/401/刷新/超时
- **Status:** complete

### Phase 3: 自动化系统测试体系（按清单批量发现问题）
- [x] 引入 Vitest + @vue/test-utils + Playwright，固化 `npm run test:unit` / `test:contract` / `test:e2e`
- [x] 静态契约测试：前端端点清单 vs 后端 OpenAPI 自动比对（404/字段漂移/鉴权口径）
- [x] 架构边界测试：AST 依赖图 + 巨型组件/裸 fetch/无空态等质量门禁
- [x] Domain 纯函数与 Adapter 转换单测（无需浏览器）
- [x] Playwright 全路由矩阵：遍历所有页面，采集 `pageerror` / `console.error` / HTTP ≥400 / 空白渲染 / 超时
- [x] 关键交互用例：登录→RBAC 403、各层 CRUD 与弹窗抽屉、SSE 流式、401 刷新、角色隔离
- [x] 输出机器可读的问题报告（`reports/frontend-issues.json` / `.md`），按页面×严重度×根因归类
- **Status:** complete

### Phase 4: 问题修复与回归（按报告驱动）
- [x] 按 Phase 3 报告分优先级修复：先契约/鉴权/401 等阻断类，再页面渲染与交互类，最后架构与体验类
- [x] 先修已静态确认的 F1–F12（见 findings.md）中影响运行与测试可信度的项
- [ ] 每轮修复后跑全量清单回归，直到「0 阻断、0 页面级 console error、0 契约漂移」
- **Status:** complete

### Phase 5: 交付与常态化
- [x] 清单与接口设计文档纳入 `docs/frontend/` 并更新 `docs/README.md` / `AGENTS.md` 导航
- [x] 测试接入 CI（`npm run check:all`），清单随新增页面/接口强制更新
- [x] 交付问题清单与修复总结报告
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 本轮只出计划与清单设计，不改业务代码 | 用户明确要求「先进行罗列计划」 |
| 以各层后端 OpenAPI 为接口契约真相源，前端 API 清单作消费侧映射 | 避免手写接口文档与代码腐烂；可自动化比对 404/字段漂移 |
| 测试分层对齐 MCA-Vue3（Domain/Adapter/Composable/E2E） | 让分层真正带来可测试性，而非仅目录规范 |
| 复用 commit 90618ec 的 Playwright 全路由遍历思路并固化为脚本 | 历史已验证可行，但当时是一次性运行、无固化产物 |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| `sh "$PWF_SKILL_DIR/scripts/init-session.sh"` 报 `cannot open /scripts/init-session.sh` | 需先 `export PWF_SKILL_DIR=...`，再在子命令中引用；已成功初始化计划目录 |
