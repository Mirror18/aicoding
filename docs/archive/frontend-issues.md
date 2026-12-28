> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

# admin 前端自动化问题报告

> 生成时间：2026-12-28T10:41:41.555Z · 遍历页面：34 · 问题总数：36（阻断 6 / 主要 4 / 次要 26 / 环境依赖 0）

## 汇总

| 页面 | 阻断 | 主要 | 次要 | 典型问题 |
|---|---:|---:|---:|---|
| `/users#rbac` | 1 | 0 | 0 | 未登录直访 /users 未被重定向到 /login（当前 http://127.0.0.1:8080/users）—— 运行中的 dev server 未设置 VITE_AUTH_ENABLED=true |
| `/` | 1 | 1 | 0 | HTTP 500 http://127.0.0.1:18088/api/l0/healthz |
| `/l0` | 2 | 1 | 0 | HTTP 500 http://127.0.0.1:18088/api/l0/v1/models |
| `/l0/playground` | 1 | 1 | 0 | HTTP 500 http://127.0.0.1:18088/api/l0/v1/models |
| `/#drawer` | 1 | 1 | 0 | HTTP 500 http://127.0.0.1:18088/api/l0/healthz |
| `quality` | 0 | 0 | 26 | host/views/OperationsView.vue: 155 行（ADR 建议 view < 80 行） |

## 逐条明细

- **[blocker]** `/users#rbac` · rbac_bypass：未登录直访 /users 未被重定向到 /login（当前 http://127.0.0.1:8080/users）—— 运行中的 dev server 未设置 VITE_AUTH_ENABLED=true
- **[blocker]** `/` · http_error：HTTP 500 http://127.0.0.1:18088/api/l0/healthz
- **[major]** `/` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/l0` · http_error：HTTP 500 http://127.0.0.1:18088/api/l0/v1/models
- **[major]** `/l0` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/l0` · http_error：HTTP 500 http://127.0.0.1:18088/api/l0/admin/metrics
- **[blocker]** `/l0/playground` · http_error：HTTP 500 http://127.0.0.1:18088/api/l0/v1/models
- **[major]** `/l0/playground` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
- **[blocker]** `/#drawer` · http_error：HTTP 500 http://127.0.0.1:18088/api/l0/healthz
- **[major]** `/#drawer` · console.error：Failed to load resource: the server responded with a status of 500 (Internal Server Error)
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
