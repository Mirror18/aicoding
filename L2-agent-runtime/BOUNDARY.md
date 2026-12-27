# L2 Agent 运行时 · 最小 MVP 边界

> 定位：可运行的 Agent 运行时——agent loop + 工具调用 + 沙箱隔离。

## 一句话目标

一个能跑的 Agent 运行时：通过 L1 网关调用模型，用 MCP 协议接入工具，在 Docker 沙箱里
执行危险操作，并把一次任务的多轮循环完整跑通。

## 最小 MVP（必须做）

1. **Agent loop**：ReAct 风格循环（思考 → 调用工具 → 观察结果 → 继续/结束），支持最大轮数限制
2. **模型接入**：通过 L1 网关（OpenAI 兼容）调用模型，支持流式输出
3. **MCP 工具接入**：连接 MCP Server（stdio + Streamable HTTP），自动发现工具列表，按模型返回的 tool call 执行
4. **工具权限**：按会话配置工具 allow / deny 列表，越权调用直接拒绝
5. **Docker 沙箱**：stdio MCP Server 运行在 Docker 容器内，限制内存 / CPU / 超时，网络默认禁用
6. **上下文管理**：上下文接近上限时做简单截断/摘要，不崩溃
7. **运行记录**：每次运行的轮次、工具调用、token、耗时写入 PostgreSQL（`l2` schema），可查询
8. **CLI 入口**：一条命令跑一个任务，输出过程与最终答案

## 不在最小 MVP 内（后续迭代）

- 复杂记忆系统（长期记忆、向量记忆）
- 多 Agent 协作 / 子 Agent 委派
- 精细的上下文压缩策略（先截断/摘要即可）
- Web UI（先 CLI）
- 工具市场、MCP 服务端注册中心
- 多租户与 RBAC

## 验收标准（可测）

| 项 | 标准 |
|---|---|
| 端到端 | CLI 跑一个需要调用 2 个以上工具的任务，能自动完成并输出最终答案 |
| 工具发现 | 接入 stdio 与 HTTP 两种 MCP Server，能正确列出并调用工具 |
| 权限 | 配置 deny 的工具被调用时被拒绝，且 Agent 能收到错误并继续 |
| 沙箱 | 沙箱内的 MCP Server 无法访问外网、超时被终止、内存超限被限制 |
| 上下文 | 长对话（超上下文 80%）能继续运行不崩溃 |
| 记录 | 运行记录可查询，包含每轮工具调用与 token 用量 |

## 前置依赖

- L1 网关（模型入口）；也可临时直连 OpenAI 兼容 API 开发，最后切到 L1

## 层间契约（串联要求）

- 端口 `8200`；提供 `GET /healthz`、`POST /v1/runs`、`GET /v1/runs/{run_id}`、`GET /v1/runs`
- 模型调用一律走 `AICODING_GATEWAY_URL`（OpenAI 兼容）+ `AICODING_GATEWAY_KEY`
- 提供 CLI：`agent run "<task>"`
- 运行事件（`agent_run` / `llm` / `tool`）写入 `$AICODING_TRACE_DIR`，共享 `trace_id`
- 完整契约见 `docs/integration.md`

## 交付物

- `L2-agent-runtime/` 可运行代码 + 示例配置
- 示例 MCP Server 接入配置（stdio + HTTP 各 1 个）
- `L2-agent-runtime/docs/` 设计文档（agent loop、工具协议、沙箱威胁模型）
