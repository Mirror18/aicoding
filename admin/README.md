# aicoding 统一全栈控制台（Vue 3 + Vite + TypeScript + TailwindCSS + Pinia）

成熟现代 Web 架构：**前台业务工作台（Workspace）** 与 **后台管控治理中心（Console）** 双轨一体化平台。

- **🚀 AI 业务工作台（前台使用端）**：
  - **多空间 RAG 智能问答**（`/workspace/rag`）：知识空间联合召回、混合检索、多轮 Thread 对话、反幻觉引用与证据抽屉联动、实时成本看板。
  - **Deep Research 深度研究室**（`/workspace/research`）：递归子问题树分解、联网/快照自适应抓取、结构化长篇 Markdown 报告排版与导出。
  - **Coding Agent 编程工作台**（`/workspace/coding`）：代码仓库多选、上下文定位、Unified Diff 审查、沙箱自动化测试与人工审批合并流。
  - **统一模型调试游乐场**（`/workspace/playground`）：直连 L0 引擎或 L1 网关，支持多模型热切换、思考链 `<think>` 折叠高亮与 TPS/延迟监视。
- **🛠️ 系统管控中心（后台治理端）**：
  - **L4 知识与应用管理**（`/l4`）：空间资产列表、目录挂载、文档分块入库、检索切块调试台、任务审计。
  - **L3 工作流编排中心**（`/l3`）：工作流 DAG 画布、审批 Inbox、断点续跑、Cron 调度。
  - **L2 智能体运行时**（`/l2`）：Agent Run 发起、执行轨迹 Inspector、MCP 工具注册与探针。
  - **L1 模型网关路由**（`/l1`）：渠道后端管理与连通性测试、API Key 资产与限流配额、多维用量成本报表。
  - **L0 推理引擎底座**（`/l0`）：分页 KV Cache 水位、Continuous Batching 调度队列、吞吐与 TTFT 监视。
  - **L5 评测质量飞轮**（`/l5`）：多维雷达图、用例通过率、Badcase 归因分析、基线比对与发布。
- **🌐 全局观测与运维**：微服务拓扑图（`/`）、全链路分布式 Trace（`/traces`）、全局统一运维（`/ops`）、微服务端点与凭据配置（`/settings`）。

## 启动

```bash
# 1) 先拉起后端 L0–L5 与 ops 代理（也可分别手动启动）
cd .. && ./scripts/up.sh

# 2) 统一前端控制台（:8080）
cd admin && npm install && ./scripts/dev.sh
```

## 目录结构

```
src/
├── host/                 # 宿主 Shell
│   ├── App.vue           # 现代侧边栏（工作台/管控中心/观测）+ 顶栏布局 + 全局证据抽屉与 Toast
│   ├── router/           # 动态懒加载路由（/workspace 与 /:layer）
│   ├── stores/env.ts     # Endpoints Store + Credentials Store（LocalStorage）
│   ├── stores/ui.ts      # UI State Store（主题/侧栏/表格密度）
│   └── views/            # 全景拓扑、全链路 Trace、全局运维、端点与凭据
├── modules/
│   ├── workspace/        # 业务工作台（RAG 对话、Deep Research、Coding Agent、Playground）
│   │   ├── components/   # EvidenceDrawer、DiffViewer、StepTimeline、MarkdownView、CostMetrics 等
│   │   ├── views/        # 核心前台场景交互页面
│   │   ├── api.ts        # 任务全生命周期与 SSE 实时流客户端
│   │   └── store.ts      # 响应式状态流与会话控制器
│   ├── l0-inference/     # 模型资产/性能监视/流式测速
│   ├── l1-gateway/       # 渠道管理/Key 资产/用量成本/路由策略
│   ├── l2-agent/         # Run 发起/Inspector/MCP 工具
│   ├── l3-workflow/      # DAG 画布/审批 Inbox/断点续跑/Cron 调度
│   ├── l4-knowledge/     # 知识空间资产/RAG Inspector/任务审计
│   └── l5-eval/          # 评测雷达/基线 Diff 与固化
└── shared/               # Primer 控件、图表、HTTP 客户端（SSE/流式）
```

## 构建与验证

```bash
npm run build    # vue-tsc --noEmit && vite build（按需代码拆分）
npm run preview  # 预览 dist
```

## 本地持久化（无统一登录中心）

- **Endpoints Store**：各微服务直连地址（默认 L0 `:8000`、L1 `:8100`、L2 `:8200`、L3 `:8300`、L4 `:8400`、L5 `:8500`、ops `:8090`），可在「端点与凭据」在线修改/一键恢复默认。
- **Credentials Store**：各层 Bearer Token（L1 `admin_token` 用于 `/admin/*`），请求自动装配 `Authorization: Bearer <token>`。
- **UI State Store**：深色/浅色主题、侧栏折叠、表格密度、Playground 调试 Prompt 草稿与 Trace→Playground 复现上下文。

## 架构分层规范与演进决策

本项目严格遵循 **模块化整洁架构（Modular Clean Architecture for Vue 3, MCA-Vue3）**：
- 架构决策与规范文档：[`docs/adr/0002-前端架构分层与工程解耦选型.md`](../docs/adr/0002-前端架构分层与工程解耦选型.md)、[`docs/adr/0003-渐进式视图瘦身与鉴权口径统一.md`](../docs/adr/0003-渐进式视图瘦身与鉴权口径统一.md)
- 各业务模块贯彻四层解耦：`views/` (纯表现) → `composables/` (用例与状态流) → `domain/` (核心业务规则与实体) → `api/` (接口与防腐转换层)。
- 单向依赖铁律：UI 只消费 Composable，领域层不依赖 Vue/网络库，外部数据通过 Adapter 防腐隔离。
- **自动化守护**：`npm run check:arch` 静态校验分层依赖边界，并已接入 `npm run build` 流水线，违反铁律将直接阻断构建。


## 能力清单与自动化质量门禁

- 能力清单（页面 × 能力 × 接口 × 权限 × 分层）：[`docs/frontend/capability-checklist.md`](../docs/frontend/capability-checklist.md)
- 体验治理审计（七维评分 / 成熟度 L1-L4 / 门禁与快照）：[`docs/frontend/ux-governance-audit.md`](../docs/frontend/ux-governance-audit.md)
- 接口契约设计（历史归档，现行口径见 `docs/api-conventions.md`）：[`docs/archive/api-contract-design.md`](../docs/archive/api-contract-design.md)
- 问题报告基线（历史归档）：[`docs/archive/frontend-quality-baseline.md`](../docs/archive/frontend-quality-baseline.md)
- 简洁架构样例：`src/modules/l3-workflow/domain/status.entity.ts`（纯领域规则）、`api/run.adapter.ts`（DTO 防腐）、`api/run.port.ts`（端口接口）；`src/host/api/platform.api.ts`（宿主平台适配器）。

```bash
npm run discover          # 刷新能力清单 + 后端 OpenAPI 快照
npm run test              # 契约比对 + Domain/Adapter 单测
npm run check:arch        # TypeScript AST 架构边界（覆盖 modules + host）
npm run audit:ux          # 体验治理审计：设计 token / 状态完备 / A11y / 性能预算，写回文档快照
npm run audit:ux:check    # 体验治理门禁（P0/P1 不达标退出码非 0）
npm run test:e2e -- --auth # Playwright 全路由矩阵，输出 reports/frontend-issues.*
npm run test:e2e:strict    # 严格模式（含环境依赖阻断）
npm run check:all         # 类型 + 单测 + 架构 + E2E
```
