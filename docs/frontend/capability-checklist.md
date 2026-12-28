# admin 前端能力清单（自动生成）

> 生成时间：2026-12-28T09:40:48.368Z · 来源：`node scripts/discover.mjs` · 共 33 个页面、72 处前端端点声明

权限列：`all`=所有登录用户（`VITE_AUTH_ENABLED=true` 时才强制守卫）；`public`=无需登录；其余为角色白名单。

| # | 路由 | 页面 | 行数 | 能力来源（Composable/直连） | 涉及端点（静态提取） | 权限 | 错误态 | 空态 | 加载态 |
|---|---|---|---:|---|---|---|---|---|---|
| 1 | `/` | 全景微服务拓扑 | 316 | ../stores/env | /api/platform /api/{key}/healthz /api/ops/logs/ /admin/traces /api/l1/admin/traces | all | ✓ | ✓ | ✓ |
| 2 | `/directory` | 服务与功能导航目录 | 234 | ../stores/env | - | all | — | — | — |
| 3 | `/traces` | 全链路分布式 Trace | 318 | @/shared/hooks/usePagination, ../stores/env, ../stores/ui | /api/platform /api/traces/ /admin/traces /api/traces | admin,operator | ✓ | ✓ | ✓ |
| 4 | `/users` | 用户与角色管理 | 251 | 静态/纯展示 | /api/platform /api/users /api/users/ | admin | ✓ | ✓ | ✓ |
| 5 | `/storage` | 对象存储浏览器 | 195 | 静态/纯展示 | /api/platform /api/storage/objects /api/storage/objects/ /api/storage/presign | admin,operator | ✓ | ✓ | ✓ |
| 6 | `/audit` | 审计日志 | 184 | 静态/纯展示 | /api/platform /api/audit/logs /api/audit/export | admin,operator | ✓ | ✓ | ✓ |
| 7 | `/ops` | 全局运维与健康巡检 | 241 | ../stores/env | /api/platform /api/ops/ /api/ops /api/platform/stats | all | ✓ | ✓ | ✓ |
| 8 | `/settings` | 微服务端点与凭据配置 | 146 | ../stores/env, ../stores/ui | - | all | — | ✓ | — |
| 9 | `/forbidden` | 403 无权访问 | 31 | 静态/纯展示 | - | all | — | — | — |
| 10 | `/login` | 登录 | 163 | 静态/纯展示 | - | public | ✓ | — | ✓ |
| 11 | `/register` | 注册 | 223 | 静态/纯展示 | - | public | ✓ | — | ✓ |
| 12 | `/workspace/rag` | 多空间 RAG 智能问答 | 239 | 静态/纯展示 | - | all | ✓ | ✓ | ✓ |
| 13 | `/workspace/research` | Deep Research 深度研究室 | 153 | 静态/纯展示 | - | all | — | ✓ | ✓ |
| 14 | `/workspace/coding` | Coding Agent 智能编程工作台 | 215 | 静态/纯展示 | - | all | — | ✓ | ✓ |
| 15 | `/workspace/playground` | 模型调试游乐场 | 243 | ../composables/usePlayground | - | all | ✓ | ✓ | ✓ |
| 16 | `/l0` | Overview | 73 | ../composables/useL0 | /admin/metrics /v1/models | all | ✓ | ✓ | ✓ |
| 17 | `/l0/playground` | Playground | 95 | ../composables/useL0 | - | all | ✓ | — | ✓ |
| 18 | `/l1` | Overview | 156 | 静态/纯展示 | /api/l1 /admin/routing | all | ✓ | ✓ | ✓ |
| 19 | `/l1/channels` | Channels | 313 | @/shared/hooks/usePagination, ../composables/useChannelManagement | - | all | ✓ | ✓ | ✓ |
| 20 | `/l1/keys` | Keys | 139 | ../composables/useGateway, @/shared/hooks/usePagination | /admin/keys | all | ✓ | ✓ | ✓ |
| 21 | `/l1/usage` | Usage | 131 | ../composables/useUsageDetails | /admin/usage /admin/costs | all | ✓ | ✓ | ✓ |
| 22 | `/l2` | Debugger | 78 | ../composables/useL2Runs | /v1/runs | all | ✓ | ✓ | ✓ |
| 23 | `/l2/runs` | Runs | 71 | ../composables/useL2Runs | /v1/runs | all | ✓ | ✓ | ✓ |
| 24 | `/l2/mcp` | McpTools | 175 | ../composables/useMcpTools | /api/l2 /admin/mcp/tools/ | all | ✓ | ✓ | ✓ |
| 25 | `/l3` | Runs | 123 | @/shared/hooks/usePagination, ../composables/useRuns | /api/l3 /v1/runs | all | ✓ | ✓ | ✓ |
| 26 | `/l3/workflows` | Workflows | 69 | ../composables/useWorkflows | /v1/workflows | all | ✓ | ✓ | ✓ |
| 27 | `/l3/approvals` | Approvals | 97 | ../composables/useWorkflows | - | all | ✓ | ✓ | ✓ |
| 28 | `/l3/schedules` | Schedules | 81 | ../composables/useWorkflows | /v1/schedules | all | ✓ | ✓ | ✓ |
| 29 | `/l4` | Spaces | 172 | ../composables/useKnowledge, @/shared/hooks/usePagination | /v1/spaces/{id}/reindex /v1/spaces | all | ✓ | ✓ | ✓ |
| 30 | `/l4/rag` | RagInspector | 116 | ../composables/useRagInspector | /v1/spaces/search /v1/apps/rag/query | all | ✓ | ✓ | ✓ |
| 31 | `/l4/tasks` | Tasks | 151 | ../composables/useKnowledge, @/shared/hooks/usePagination | /v1/tasks | all | ✓ | ✓ | ✓ |
| 32 | `/l5` | Radar | 197 | ../composables/useEval | - | all | ✓ | ✓ | ✓ |
| 33 | `/l5/baseline` | Baseline | 165 | ../composables/useEval | - | all | ✓ | ✓ | ✓ |

## 分层健康度速览

- 视图层直接网络调用：0 页（MCA-Vue3 要求 View 仅消费 Composable）
- 超过 ADR 建议 80 行的页面：28 页
- 缺少空态处理：5 页
- 缺少加载态：3 页

## 端点清单

详见 [`frontend-api-inventory.json`](frontend-api-inventory.json)；契约比对：`npm run test:contract`。
