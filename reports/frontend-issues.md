# admin 前端自动化问题报告

> 生成时间：2026-12-28T16:25:16.889Z · 遍历页面：34 · 问题总数：48（阻断 7 / 主要 4 / 次要 26 / 环境依赖 11）

## 汇总

| 页面 | 阻断 | 主要 | 次要 | 典型问题 |
|---|---:|---:|---:|---|
| `/` | 0 | 1 | 0 | HTTP 503 http://127.0.0.1:18088/api/l0/healthz |
| `/workspace/rag` | 2 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/apps/rag/threads |
| `/workspace/research` | 1 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces |
| `/workspace/coding` | 1 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces |
| `/l0` | 0 | 1 | 0 | HTTP 503 http://127.0.0.1:18088/api/l0/v1/models |
| `/l0/playground` | 0 | 1 | 0 | HTTP 503 http://127.0.0.1:18088/api/l0/v1/models |
| `/l4` | 1 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces |
| `/l4/rag` | 1 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces |
| `/l4/tasks` | 1 | 0 | 0 | HTTP 500 http://127.0.0.1:18088/api/l4/v1/tasks?limit=50 |
| `/#drawer` | 0 | 1 | 0 | HTTP 503 http://127.0.0.1:18088/api/l0/healthz |
| `quality` | 0 | 0 | 26 | host/views/OperationsView.vue: 155 行（ADR 建议 view < 80 行） |

## 逐条明细

- **[environment]** `/` · http_error：HTTP 503 http://127.0.0.1:18088/api/l0/healthz
- **[major]** `/` · console.error：Failed to load resource: the server responded with a status of 503 (Service Unavailable)
- **[blocker]** `/workspace/rag` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/apps/rag/threads
- **[environment]** `/workspace/rag` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/workspace/rag` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces
- **[blocker]** `/workspace/research` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces
- **[environment]** `/workspace/research` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/workspace/coding` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces
- **[environment]** `/workspace/coding` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[environment]** `/l0` · http_error：HTTP 503 http://127.0.0.1:18088/api/l0/v1/models
- **[major]** `/l0` · console.error：Failed to load resource: the server responded with a status of 503 (Service Unavailable)
- **[environment]** `/l0` · http_error：HTTP 503 http://127.0.0.1:18088/api/l0/admin/metrics
- **[environment]** `/l0/playground` · http_error：HTTP 503 http://127.0.0.1:18088/api/l0/v1/models
- **[major]** `/l0/playground` · console.error：Failed to load resource: the server responded with a status of 503 (Service Unavailable)
- **[blocker]** `/l4` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces
- **[environment]** `/l4` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/l4/rag` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/spaces
- **[environment]** `/l4/rag` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/l4/tasks` · http_error：HTTP 500 http://127.0.0.1:18088/api/l4/v1/tasks?limit=50
- **[environment]** `/l4/tasks` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[environment]** `/#drawer` · http_error：HTTP 503 http://127.0.0.1:18088/api/l0/healthz
- **[major]** `/#drawer` · console.error：Failed to load resource: the server responded with a status of 503 (Service Unavailable)
- **[minor]** `quality` · large_view：host/views/OperationsView.vue: 155 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：host/views/ServiceDirectoryView.vue: 234 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：host/views/SettingsView.vue: 146 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：host/views/TopologyView.vue: 203 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：host/views/TracesView.vue: 175 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：host/views/UsersView.vue: 134 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/auth/views/LoginView.vue: 163 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/auth/views/RegisterView.vue: 223 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l0-inference/views/Playground.vue: 95 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l1-gateway/views/Channels.vue: 313 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l1-gateway/views/Keys.vue: 139 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l1-gateway/views/Overview.vue: 156 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l1-gateway/views/Usage.vue: 131 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l2-agent/views/McpTools.vue: 175 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l3-workflow/views/Approvals.vue: 97 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l3-workflow/views/Runs.vue: 123 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l3-workflow/views/Schedules.vue: 81 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l4-knowledge/views/RagInspector.vue: 116 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l4-knowledge/views/Spaces.vue: 172 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l4-knowledge/views/Tasks.vue: 151 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l5-eval/views/Baseline.vue: 165 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/l5-eval/views/Radar.vue: 197 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/workspace/views/CodingStudioView.vue: 215 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/workspace/views/PlaygroundView.vue: 243 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/workspace/views/RagChatView.vue: 239 行（ADR 建议 view < 80 行）
- **[minor]** `quality` · large_view：modules/workspace/views/ResearchLabView.vue: 153 行（ADR 建议 view < 80 行）
