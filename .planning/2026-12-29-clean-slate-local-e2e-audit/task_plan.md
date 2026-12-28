# Task Plan: 清空数据 + 本地全栈 + 前端驱动全调用审计与修复

## Goal
清空全部运行态数据后，以 dev-local 形态（基础服务层 Docker、其余本地进程）拉起全栈；
从 admin 前端出发把 33 个页面 / 72 处声明端点对应的真实调用全部走通；
按契约/鉴权/路由/数据/前端/可观测六维审计问题并分层修复，回归到 0 阻断。

## Plan Doc
`docs/plans/2026-12-29-清空数据本地全栈前端驱动联调审计计划.md`

## Next Step
全部阶段完成；交付结论见 `reports/local-fullstack-audit.md`。

## Current Phase
Phase 5（complete）

## Phases

### Phase 0: 清空数据（可复现基线）
- [x] `./scripts/down.sh` 回收本地进程；`docker compose ... down -v --remove-orphans`；清理残余 `aicoding*` 卷
- [x] 清 `.run/{pids,logs,env,env.sh,env-dev.sh,gateway_key,l0_backend.json,prometheus/*}`、`traces/*`、`reports/frontend-issues.*`
- [x] 自检：无 aicoding 容器/卷、关键端口无监听
- **Status:** complete

### Phase 1: 起本地全栈并就绪
- [x] 依赖自检（venv / node_modules / jar）
- [x] `./scripts/dev-up.sh`（Docker 基础服务 + 本地 L0–L5/ops/Java 5）
- [x] 启动 admin vite :8080（VITE_AUTH_ENABLED=true）
- [x] 首次运行初始化数据核验（admin 用户 / L1 Key / l0-local 后端 / Flyway V1–V6）
- [x] 就绪门禁：smoke-platform、smoke-infra local、smoke.sh
- **Status:** complete

### Phase 2: 前端驱动全调用矩阵
- [x] 扩展 e2e 为调用审计模式（记录请求/响应/状态码/trace_id）
- [x] 33 页首屏 + 各模块真实业务交互（CRUD/审批/SSE/上传下载/评测）
- [x] 72 端点覆盖比对（UI 不可达用 curl 补测）
- [x] 产出 reports/frontend-call-matrix.json|md
- **Status:** complete

### Phase 3: 审计与定级
- [x] 六维审计 + P0–P3 定级 + 根因定位到文件/配置
- [x] 产出 reports/local-fullstack-audit.md
- **Status:** complete

### Phase 4: 分层修复与回归
- [x] P0/P1 → P2 → P3 逐条修复（修在正确层，遵守三条核心裁决）
- [x] 每批修复回归 + 全量矩阵重跑
- [x] 同步文档/配置真相源
- **Status:** complete

### Phase 5: 交付
- [x] 全部门禁通过（矩阵 0 阻断、契约、smoke 三件套、受影响层测试、build）
- [x] 审计报告 + 修复总结 + 计划状态更新
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 基础服务层=Docker 中间件，其余=本地进程（dev-local） | 用户要求；仓库已有 `dev-up.sh` 同路径脚本 |
| 本轮只验证 dev-local，不回归 compose | 控制改动面，compose 与 dev-local 同配置路径 |
| 前端为唯一入口，UI 不可达端点用 curl 补测 | 用户要求「从前端开始，完成所有的调用」 |
| `.run/backups/` 默认保留 | 属历史备份非运行态数据（待确认） |

## Resolved Questions
1. 基础服务层 = Docker 中间件；其余本地进程（dev-up.sh）。
2. `.run/backups/` 一并删除。

## Errors Encountered
| Error | Resolution |
|-------|------------|

## Findings / Fixes
- 共修复 10 项（B1–B10），详见 `reports/local-fullstack-audit.md` §2。
