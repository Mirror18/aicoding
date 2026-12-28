> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

# 全链路联调报告（2026-12-27）

> 范围：按 [`docs/integration.md`](../integration.md) 约定的拓扑，把 L0 → L1 → L2 → L3 → L4 真实串起来，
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

---

## 5. 解耦整改后复测（本地环境二次联调）

> 触发原因：L0–L5 完成「独立运行 / 可替换」解耦整改（L4 编排端口化、L1 预设默认关闭、
> L0 模型名派生、Trace 契约对齐等）后，对全后端层级做一次真实本地环境复测（RTX 4060 8G + 本地 PG/Redis/RabbitMQ）。
> 复测脚本与拓扑不变：`./scripts/up.sh` → `./scripts/smoke.sh`，并追加控制面与独立运行检查。

### 5.1 复测结果

| 检查项 | 结果 |
|---|---|
| `up.sh` 全量拉起 L0–L5 + ops | ✅ 全部就绪（L5 首次启动曾失败，见 §5.2 #1，修复后正常） |
| 7 项全链路冒烟（`scripts/smoke.sh`） | ✅ 连续 2 次通过（含 L4 九步与 L5 judge） |
| ops 代理触发冒烟（`POST /ops/smoke` 流式） | ✅ `exit_code=0`；`GET /ops/smoke/status` 记录完整 |
| L1 控制面：`/admin/usage` `/admin/costs` `/admin/keys` `/admin/backends` `/admin/routing` `/admin/backend-presets` `/admin/traces` `/admin/traces/{id}/tree` | ✅ 全部 200，Trace 树跨层成链（L2→L1→L0） |
| L1 后端开关：`l0-local` 由 `up.sh` 显式启用，其余预设（deepseek/anthropic/gemini/openai/openai-compat）`enabled=false` | ✅ 符合「默认无启用后端」约定 |
| L1 异常路径：鉴权失败 401、未知模型 404 `model_not_found` | ✅ 错误码与契约一致 |
| L2 `/v1/runs`、`/admin/mcp/tools`、`/v1/runs/{id}` | ✅ 正常（`/admin/mcp/tools` 返回 calc 等 Server 状态） |
| L3 `/v1/workflows` `/v1/runs` `/v1/schedules`（注册 + `fire` → run `SUSPENDED` 停在审批） | ✅ 调度与审批链路正常 |
| L4 `/v1/system/info`（`orchestrator_mode=l3`、`llm_mode=l1`、`sandbox_mode=l2`）、`/v1/system/downstream`（l1/l2/l3 均 `ok`） | ✅ |
| L4 独立运行：`AICODING_ORCHESTRATOR_MODE=local` + `AICODING_LLM_MODE=mock` 另起 :8401，建空间→入库→提交 RAG 任务 | ✅ 任务 `completed` 且带引用 `[1]`（未依赖 L3/L1） |
| L5 报表服务：`/reports` `/reports/latest` `/baseline` `/baseline/diff` | ✅ 全部 200 |
| L5 评测 L2（`--target 8200`）与 L5 评测 L3 工作流（`--target 8300 --workflow-id wf_it_eval_agent`） | ✅ 均通过，Trace 贯穿 L5→…→L0 |
| admin 构建（`npm run build` + `check:arch`） | ✅ 通过 |
| 各层日志 `Traceback/ERROR/WARNING` 扫描 | ✅ 无（`traces/trace.jsonl` 中仅历史/负向用例错误） |

### 5.2 本轮发现并修复的问题

| # | 问题（现象） | 根因 | 修复 | 涉及层 |
|---|---|---|---|---|
| 1 | `up.sh` 启动 L5 失败：`Error: Invalid value for '--baseline': Directory 'baselines/current_baseline.json' is a file.` | `eval serve` 的 `--baseline` 选项声明为目录（`file_okay=False`），但默认值是**文件**路径，Click 校验默认值时直接报错 | 改为 `click.Path(dir_okay=False, path_type=Path)`（不加 `exists=True`，保持缺失基线可启动）；新增 `tests/unit/test_cli.py` 回归测试 | L5 |
| 2 | 首次冒烟第 3 步失败：`L2 Agent run` 返回 `tool_calls=[]`（模型未发起 `calc.multiply` 调用，直接答 84） | L2 的 Agent 循环**从未传 temperature**，L0 默认 `0.7`，小模型工具选择不稳定（约 1/8 概率不调工具） | `AgentConfig` 新增 `temperature: float \| None = 0.0`（可配 0–2），`run_loop` 透传给 `chat_completion`；同步 `docs/config.example.toml`、`docs/reference/config.md`，补单测断言透传与默认值 | L2 |
| 3 | admin L2 模块的 `l2Api.listMcpTools()` 指向 `/v1/mcp/tools`（404） | 该文件沿用旧路径；实际契约与 `useMcpTools.ts` 均为 `/admin/mcp/tools` | 改为 `/admin/mcp/tools`（当前为未被引用的残留 API，顺手对齐契约） | admin |

### 5.3 复测后测试基线

| 层 | 结果 |
|---|---|
| L0 | 57 passed |
| L1 | 83 passed |
| L2 | 171 passed |
| L3 | 221 passed |
| L4 | 89 passed |
| L5 | 97 passed |
| 合计 | **718 passed** |
