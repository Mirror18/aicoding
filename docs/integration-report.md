# 全链路联调报告（2026-12-27）

> 范围：按 [`docs/integration.md`](integration.md) 约定的拓扑，把 L0 → L1 → L2 → L3 → L4 真实串起来，
> L5 环绕 L2 / L3 做评测；全部服务共享同一 `AICODING_TRACE_DIR`，用真实 Qwen3-0.6B（GPU）验证。
> 固化脚本：`scripts/up.sh`（一键拉起 L0–L4）、`scripts/smoke.sh`（7 项端到端冒烟）、`scripts/down.sh`。

## 1. 最终验证结果

| 步骤 | 验证内容 | 结果 |
|---|---|---|
| 0 | L0–L4 `/healthz` | ✅ 全部 200 `{"status":"ok"}` |
| 1 | L0 `/v1/chat/completions` 直连 | ✅ Qwen3-0.6B 返回正常（`/no_think` 关思考） |
| 2 | L1 鉴权调用 + `/admin/usage` | ✅ 用量落库（backend=`l0-local`），响应头回传 `X-Trace-Id` |
| 3 | L2 `POST /v1/runs`（calc.multiply 工具调用） | ✅ `status=ok`、`final_answer` 含 `84`、工具调用记录完整 |
| 4 | L3 工作流（`agent` + `approval` 步骤） | ✅ 触发后 `SUSPENDED` → 审批 → `COMPLETED`，步骤输出正确 |
| 5 | L4 自带冒烟（RAG 带引用 + Deep Research + Coding Agent 补丁/沙箱/审批） | ✅ 9 项全通过 |
| 6 | L5 `eval run` 评测 L2（2 条 calc 用例 + LLM-as-judge） | ✅ 总分 1.0、门禁退出码 0、生成 JSON/Markdown 报告 |
| 7 | 全链路 Trace 按 `trace_id` 串联 | ✅ L1→L0、L2→L1→L0、L3→L2→L1→L0、L5→L2→L1→L0 均命中同一 `trace_id` |

额外验证：
- L5 `WorkflowTarget` → L3（agent 步骤）→ L2 → L1 → L0：用例通过（tool=1.0 / task=1.0 / judge=1.0），同一 `tr_eval_*` 贯穿 5 层。
- L4 RAG 请求带 `X-Trace-Id`：L4 → L1 → L0 同 `trace_id` 落盘。

## 2. 联调发现的问题与修复

| # | 问题（现象） | 根因 | 修复 | 涉及层 |
|---|---|---|---|---|
| 1 | L3 工作流 `agent` 步骤报 `L2 Agent 运行时返回 404` | `agent_step.py` 拼成 `{agent_url}/runs`，而层间契约 L2 接口是 `POST /v1/runs`（默认 `agent_url` 不带 `/v1`） | 统一规范化为 `{agent_url}/v1/runs`（已带 `/v1` 不重复拼接），单测与 `workflow-spec.md` 同步 | L3 |
| 2 | Trace 链断裂：L1 网关事件与 L0 事件 `trace_id` 不同 | L1 转发后端时没有携带 `X-Trace-Id`，L0 自行生成了新 `trace_id`（违反“请求头贯穿整条调用链”） | `OpenAICompatClient` 非流式/流式均透传 `X-Trace-Id`；`Router.chat/chat_stream` 接收并下传 `trace_id`；新增单测 | L1 → L0 |
| 3 | L4/L5 传入的 `trace_id` 被 L3 丢弃（换成新的 `tr_<16hex>`） | L3 `normalize_trace_id()` 只接受 `tr_` + 16hex（长度 19），而 L4 生成 `tr_<ts>_<8hex>` / `tr_<12hex>`、L5 生成 `tr_eval_<16hex>` | `trace_id` 视为不透明标识：合法 `tr_*` 原样透传，仅在缺失/非法时生成 `tr_<16hex>`；补单测与 API 文档 | L3（兼容 L4/L5） |
| 4 | L5 评测 L3 工作流时 `final_answer` / `tool_calls` 为空，用例误判失败 | L3 触发接口 `POST /v1/workflows/{id}/runs` 同步返回终态但只含摘要（无 `steps`），L5 `WorkflowTarget` 见到终态就不再 GET 详情 | 触发响应为终态且不含 `steps` 时补一次 `GET /v1/runs/{run_id}` 获取步骤输出；补单测 | L5 → L3 |
| 5 | L2 `POST /v1/runs` 仅认请求体 `trace_id`，忽略请求头 `X-Trace-Id` | 入口未读取请求头，与契约“请求头贯穿调用链”不一致（L3/L5 因同时传 body 未暴露） | 请求体优先、缺省回落 `X-Trace-Id` 请求头；补单测 | L2 |
| 6 | 仅按契约环境变量一键串联时，L3 `llm` 步骤请求 `gpt-4o-mini` 在本地 L1 404 | L3 `default_model` 默认 `gpt-4o-mini`，与本地栈默认模型 `qwen3-0.6b` 不一致（L2/L4 默认已是 `qwen3-0.6b`） | L3 `default_model` 默认改为 `qwen3-0.6b`，同步配置/文档/测试；`docs/integration.md` 环境变量表补 `AICODING_DEFAULT_MODEL` | L3 / 契约 |
| 7 | L5 默认 Judge 模型 `qwen2.5-72b-instruct` 在本地 L1 404，Judge 静默兜底 0 分拉低总分 | 默认值指向云端模型，本地一键串联没有该模型 | 默认 `judge_model` 改为 `qwen3-0.6b`（可用 `AICODING_JUDGE_MODEL` / `--judge-model` 覆盖），同步文档与测试 | L5 |
| 8 | L4 内部存在两种 `trace_id` 形态（`tr_<12hex>` 与 `tr_<ts>_<8hex>`） | 中间件与 `trace.new_trace_id()` 各写了一份生成器 | 中间件复用 `app_server.trace.new_trace_id()` | L4 |
| 9 | 契约与实现偏差：L4 事件 `kind=app_task` 不在 `docs/integration.md` 白名单 | L4 侧文档已扩展，父契约未同步 | `docs/integration.md` 的 `kind` 列表补 `app_task`，并补充 `trace_id` 透传规则说明 | 契约 |

## 3. 复现方式

```bash
cd /home/mirror/projects/dev/aicoding
./scripts/up.sh          # 拉起 L0–L4（自动签发本地 L1 Key，写 .run/env.sh）
./scripts/smoke.sh       # 7 项全链路冒烟（约 2 分钟，含 L4 自带冒烟与 L5 judge）
./scripts/down.sh        # 停止服务
```

测试回归（各层单测，含后续架构审计修复）：

| 层 | 结果 |
|---|---|
| L1 | 69 passed |
| L2 | 167 passed |
| L3 | 218 passed, 1 skipped |
| L4 | 75 passed |
| L5 | 93 passed |

## 4. 已知边界（本次未改）

- 更完整的分层问题与架构债见 [`docs/architecture-audit.md`](architecture-audit.md)。
- L4 Coding 的 `AICODING_SANDBOX_MODE=l2` 会把测试任务交给 L2，但 L2 默认 `agent.toml` 只启用 `calc` MCP Server，
  没有代码执行/测试 MCP 工具；端到端“L4 沙箱委托 L2 跑测试”需要先为 L2 配置对应 MCP Server。
- 跨层 `parent_id` 关联：当前契约只约定 `X-Trace-Id` 贯穿，层内 span 有父子关系、跨层事件以同一 `trace_id` 归组，
  尚未引入跨层 `parent_span_id` 请求头。
- 使用 Qwen3 思考模型时，短 `max_tokens` 会被思考内容占满导致 `content` 为空；冒烟中统一用 `/no_think` 或足够大的
  `max_tokens`，属于模型行为而非链路问题。
