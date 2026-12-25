# L3 工作流编排 · 最小 MVP 边界

> 定位：让 Agent 任务可持久化、可恢复、可审批的工作流引擎。

## 一句话目标

把一次 Agent 运行变成可持久化的工作流：每个步骤有 checkpoint，进程崩溃后能从断点恢复；
关键步骤可配置人工审批；失败自动重试；支持定时触发。

## 最小 MVP（必须做）

1. **工作流定义**：用 YAML/JSON 定义步骤（模型调用、工具调用、条件分支、人工审批、并行步骤）
2. **Durable 执行**：每个步骤完成后持久化状态与输出（PostgreSQL），进程重启后从最后完成的步骤继续
3. **断点续跑与幂等**：已完成的步骤不重复执行；工具调用带幂等键，重放不产生副作用
4. **失败重试**：步骤级重试策略（次数、退避），超过次数进入失败状态并可人工重跑
5. **人工审批（HITL）**：审批步骤暂停工作流，提供 approve / reject 接口，审批结果驱动后续分支
6. **定时触发**：cron 表达式触发工作流
7. **执行记录**：每次运行的步骤状态、耗时、输出、错误可查询；支持导出

## 不在最小 MVP 内（后续迭代）

- 可视化编排界面（先用 YAML + CLI/API）
- 分布式多 worker 调度（单进程 worker 即可）
- 确定性回放（先做状态恢复，回放作为加分项）
- 复杂并行/子工作流嵌套（先支持简单并行）
- 多租户与权限

## 验收标准（可测）

| 项 | 标准 |
|---|---|
| 持久化 | 工作流执行到第 N 步时 kill 进程，重启后从第 N 步继续，已完成步骤不重跑 |
| 幂等 | 工具调用步骤在恢复/重试时不重复产生副作用（用幂等键验证） |
| 重试 | 注入失败的步骤按配置重试，超限后标记失败且可人工重跑 |
| 审批 | 审批步骤暂停，approve 后继续执行，reject 后走拒绝分支 |
| 定时 | cron 触发的工作流按计划执行 |
| 记录 | 运行详情 API 返回完整步骤状态与输出 |

## 前置依赖

- L2 Agent 运行时（工作流步骤可调用 Agent / 工具）；也可先用 mock 步骤独立开发

## 层间契约（串联要求）

- 端口 `8300`；提供 `GET /healthz`、`POST /v1/workflows`、`POST /v1/workflows/{id}/runs`、
  `GET /v1/runs/{run_id}`、`POST /v1/runs/{run_id}/approvals/{step_id}`、`POST /v1/schedules`、
  `GET /v1/runs/{run_id}/export`
- 步骤通过 `AICODING_AGENT_URL` 调 L2、通过 `AICODING_GATEWAY_URL` 调 L1
- 提供 CLI：`wf run <workflow.yaml>`
- 事件（`workflow_run` / `workflow_step` / `approval`）写入 `$AICODING_TRACE_DIR`
- 完整契约见 `docs/integration.md`

## 交付物

- `L3-workflow-orchestration/` 可运行代码 + 示例工作流定义
- 恢复/幂等/审批的测试用例
- `L3-workflow-orchestration/docs/` 设计文档（状态机、持久化模型、幂等设计）
