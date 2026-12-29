> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

> 当前事实与现行契约见 [`api-conventions.md`](../api-conventions.md)（网关统一鉴权/规范化/Nacos 配置）、
> [`api-inventory.md`](../api-inventory.md)（外部路径与配置清单）；层间原生契约见 [`integration.md`](../integration.md)，
> 替换入口见 [`layer-replacement-guide.md`](../layer-replacement-guide.md)。本文为 2026-12-27 的架构审计记录。

# 分层架构审计（从 L4 往前逐层，2026-12-27）

> 目标：按「每层职责单一、层间解耦、不重复造同一功能」的原则，从 L4 依次往下检查到 L0。
> 结论分为「已修复」与「待收敛（架构债）」，后者给出影响与建议，不阻塞当前可运行链路。
> 联调验证见 [`docs/integration-report.md`](integration-report.md)，层间契约见 [`docs/integration.md`](../integration.md)。

## 总览

| 层 | 主要问题 | 状态 |
|---|---|---|
| L4 应用与知识层 | Coding Agent 真实用例不可用；L4 重试非幂等 POST；L4 本地重复维护单价折算；L4 与 L3 的任务状态机/审批职责重叠；L4 本地沙箱与 L2 沙箱职责重叠；RAG `thread_id` 只声明未落地 | 全部已修复（编排迁 L3、沙箱迁 L2） |
| L3 工作流编排 | agent 步骤 URL、trace_id 白名单、默认模型（前一轮已修）；内置工具 `echo/now/add` 与 L2 MCP 工具重叠；LLM 步骤重试与 L1 回退存在潜在重复计费 | 内置工具/重试语义待后续收敛；已新增任务编排回调、cancel API 与父 span 传播 |
| L2 Agent 运行时 | 无（按设计不重试模型调用，避免重复计费）；示例 calc MCP 与 L3 内置工具重叠；Docker 沙箱原来缺通用测试执行 MCP 工具 | 已新增 `test_runner` MCP Server（受控 pytest/python/unittest），L4 沙箱统一委托 L2 |
| L1 模型网关 | `X-Trace-Id` 未下传后端（前一轮已修）；非流式响应未暴露成本，导致 L4 重复维护单价表 | 已修复 |
| L0 推理引擎 | `/v1/models` 硬编码模型名（未随 `--model` 变化）；已支持 `x-parent-span-id` 但上游未传 | 三者均已修复（L4→L3→L2→L1 逐层传 `X-Parent-Span-Id`，L0 `parent_id` 已连成调用树） |
| 跨层公共 | 代码级无跨层 import（全部 HTTP + 环境变量解耦）；各层各自实现 OpenAI HTTP 客户端/Trace writer 属于「按契约独立落盘」的刻意重复，不视为功能重复 | 符合解耦要求 |

---

## L4 应用与知识层（逐项）

### 已修复

1. **Coding Agent 真实用例不可用（对应任务历史上两条同标题 task）**
   - 现象：在 Web 工作台提交 Coding 任务，`files=[]` + `workdir` 时任务直接 `completed`，输出「未检索到可修改的代码文件」；
     显式填绝对路径时 LLM 调完才失败「拒绝写入绝对路径」。
   - 根因：`CodingProfile._select_files()` 只从代码空间 artifact 读文件，不读 `workdir` 本地文件；
     `write_file_safely()` 拒绝绝对路径但路由/Profile 未提前归一化；无文件时返回 `completed` 而非失败。
   - 修复：
     - 新增 `normalize_explicit_path()`：提供 `workdir` 时允许 workdir 内绝对路径并归一化为相对路径，越界/空路径提前拒绝；
     - 显式文件先查代码空间，再安全读 `workdir` 本地文件，两处都无内容时明确失败；
     - `POST /v1/apps/coding/tasks` 校验 `space_ids`/`files` 至少有一项（400 `missing_files`）、`workdir` 必须存在（400 `workdir_not_found`）、路径越界 400 `invalid_file_path`；
     - 代码检索无结果时任务置 `failed` 并给出可操作提示，不再产生「空跑 completed」任务。
   - 验证：`L4/scripts/smoke.sh` 新增第 9 步 Coding Agent（本地仓库 → Unified Diff → `pytest` 沙箱 passed → 人工审批），
     真实 Qwen3-0.6B 经 L1 跑通；单测覆盖 workdir 绝对路径归一化、越界拒绝、无文件失败。

2. **L4 客户端重试非幂等 POST（会重复计费 / 重复建任务）**
   - 现象：`BaseHTTPClient.request()` 对任意方法 5xx/超时都按 `AICODING_MAX_RETRIES` 重试；
     L1 网关已经做了后端冷却与回退，L4 再重试对话会重复计费；L2 `POST /v1/runs`、L3 `POST .../runs` 重试会重复执行任务。
   - 修复：默认只对幂等请求（`GET/HEAD/OPTIONS`）重试，POST 不自动重试（需要时显式 `retry=True`）；
     新增单测验证对话 POST 503 只请求一次、GET `/models` 仍会重试。

3. **L4 重复维护模型单价表（与 L1 成本口径漂移）**
   - 修复：L1 非流式成功响应新增 `X-Cost-Usd` 响应头（与 `/admin/usage` 同源，8 位小数）；
     L4 `L1GatewayClient.chat()` 优先读取该头，仅在缺失（Mock/旧网关）时回退本地单价折算。
     单测覆盖「响应头优先」与「无头回退」两条路径；文档同步更新。

4. **RAG 会话线程只声明未落地**
   - 现象：`RagQueryRequest.thread_id`、`/threads` 与 `chat_messages` 表都已存在，但查询路由与 Profile 完全忽略 `thread_id`，多轮对话实际不生效。
   - 修复：路由校验线程存在（404 `thread_not_found`）、未传 `space_ids` 时沿用线程的 `selected_space_ids`；
     `RagProfile` 注入最近 10 条历史消息并在完成后持久化本轮 user/assistant 消息；补充 API 测试。

5. **小缺陷：任务取消绕过状态机**
   - 修复：新增 `TaskManager.cancel_task()`，走 `assert_transition` 校验、记录 Trace 事件并关闭事件流；路由不再直接调用私有 `_set_status`。

### 已按「重复功能下沉到最前层」原则重构（本轮）

1. **L4 任务状态机/审批 → 迁到 L3 工作流引擎（已修复）**
   - L4 删除 `ALLOWED_TRANSITIONS` / `assert_transition` 等状态迁移矩阵，`TaskManager` 不再决定状态流转与审批语义；
   - L3 新增 `POST /v1/runs/{run_id}/cancel`，L4 通过 `L3TaskOrchestrator` 注册并触发两个工作流：
     - `wf_l4_task`：`execute_profile`（HTTP 回调 L4）→ END；
     - `wf_l4_task_approval`：`execute_profile` → `condition`（是否需要审批）→ `approval_gate`（L3 审批步骤，`reject_target` 分支）→ `finalize_approve` / `finalize_reject`（回调 L4 落定补丁与任务终态）。
   - L4 新增内部回调端点 `/internal/orchestration/tasks/{execute,finalize}`（`app_server/api/routes_internal.py`）：只负责执行 Profile、落库应用数据、推送 SSE；
   - L4 任务表新增 `l3_run_id` 记录对应 L3 运行；L4 的 `resolve_approval`/`cancel_task` 委托 L3 审批/取消 API；`app_server/core/orchestrator/orchestrator.py` 封装 L3 编排客户端；
   - 生产调用链：`L4 API → L4 TaskManager → L3 工作流（状态机/持久化/审批）→ L4 /internal 回调 → Profile/Runtime`；
     单测通过 `tests/fakes.py::FakeOrchestrator` 作为 L3 测试替身（仅测试代码，不在生产层重复实现状态机）。
   - 验证：真实 L4 Coding 任务经 L3 `wf_l4_task_approval` 跑通：`execute_profile` → `check_approval` → `approval_gate(SUSPENDED)` → 审批 → `finalize_approve(COMPLETED)`。

2. **L4 本地沙箱 → 迁到 L2 `test_runner` MCP（已修复）**
   - L2 新增 `examples/mcp/test_runner_server.py`（stdio MCP，标准库实现）：工具 `run_tests(workdir, command, timeout_s)`，
     命令白名单 `pytest/python/python3/unittest`、禁止 `-c` 与 `..`/元字符、无 shell、超时与输出截断；
     在 `docs/config.example.toml` 中默认启用为 `test_runner` MCP Server；
   - L4 删除 `LocalSandbox` 与本地命令执行逻辑（`sandbox_mode` 仅支持 `l2`，默认 `l2`）；`L2Sandbox` 通过 L2 Agent 调用
     `test_runner.run_tests` 并解析工具返回的 JSON 结果，无工具调用不再误判 `passed`；
   - 验证：L4 Coding 冒烟经 L2 `test_runner` 真实执行 `pytest` 得到 `passed`；L2 新增 `test_mcp_test_runner.py` 覆盖通过与拒绝场景。

3. **文档层级描述与实现对齐（已修复）**
   - 原 `ARCHITECTURE.md` 将「网页抓取工具」画在 L2 客户端下，实际 Deep Research 抓取由 L4 `apps/research/crawler.py` 完成；已更新图示与任务编排说明。

### 待收敛（L4 内核能力）

1. **嵌入不是语义向量（P1）**：`core/spaces/embeddings.py` 用 blake2b 哈希 trick（256 维），Dense 路近似词面匹配；`embedding_dim` 强校验 `== 256` 且与 `vector(256)` schema 绑死。
   - 建议：走 L1 统一出口——L0 扩 `/v1/embeddings`，L1 增路由/计费/模型类型/云端 embedding，L4 抽 `EmbeddingProvider` 客户端（哈希作 mock/离线兜底）；维度改迁移可配。
2. **缺上下文预算管理（P1）**：证据仅按 `max_chars` 截断，RAG 历史固定最近 10 条，无按模型窗口分摊。
   - 建议：L1 提供能力层（backend `context_window`/`max_output_tokens`、`/v1/models` 返回 `context_length`、超窗 `400 context_length_exceeded`、新增 `POST /v1/count_tokens`）；L4 Runtime 加 `BudgetedContext` 按窗口分配 system / 证据 / 历史 / 输出预算。
3. **检索策略不可调（P2）**：融合权重写死 0.5/0.5，无 reranker / 查询改写 / 检索缓存。
   - 建议：L4 `SpaceEngine` 接 `SearchOptions`（权重/元数据过滤）、可选查询改写、带索引版本的检索缓存；rerank 走 L1 新增 `/v1/rerank`，L4 召回 `top_k×3` 后重排。
4. **校验只到格式级（P2）**：`Verifier` 只校验 `[n]` 编号与代码行号存在性，不判语义蕴含；指标口径需区分「引用正确率」与「事实正确率」。
   - 建议：保留格式校验为必做层，新增 `EntailmentVerifier` 端口；**`NLIVerifier` 默认开启**（走 L1 `/v1/rerank` 支持分），LLM 判定可选；结果只标注不删改。

> **降级不得静默（适用于以上 4 项全部降级路径）**：任何兜底/降级分支必须输出结构化 `warning` 日志（`event="degrade"` + `component`/`reason`/`fallback`/`trace_id`）、写一条 `name="degrade.<component>"` 的 Trace 事件、并在结果/步骤 `output_payload.degraded` 标注；同一原因首次 INFO 一次性、后续 DEBUG。embedding 生产默认不静默回退哈希向量，需 `AICODING_ALLOW_HASH_FALLBACK=true` 显式开启。

> 完整内核能力清单与缺口见 [`layer-replacement-guide.md`](../layer-replacement-guide.md) §6.5 与
> `L4-application-knowledge/docs/explanation/kernel-profile-architecture.md` 第四节。

---

## L3 工作流编排

### 前一轮已修复（回顾）
- `agent` 步骤调用 L2 归一化为 `POST {agent_url}/v1/runs`；
- `normalize_trace_id()` 接受上游 `tr_*` 原样透传（兼容 L4/L5 的 `tr_eval_*` 等形态）；
- `default_model` 默认改为 `qwen3-0.6b`，与本地栈一致。

### 待收敛
1. **内置工具 `echo/now/add` 与 L2 `calc` MCP 工具重叠（低优先级）**
   - `workflow_engine/steps/tool_step.py` 内置 `echo/now/add`；L2 `examples/mcp/calc_server.py` 有 `add/multiply/echo`。
   - 说明：L3 保留最小内置工具用于「不依赖 L2 的独立/离线模式」（`docs/integration.md` §5 允许），
     不用于真实业务工具；建议后续把示例工作流中的 `add/echo` 换成 HTTP 工具或 L2 工具，避免概念混淆。
2. **LLM 步骤重试与 L1 回退的重复计费风险（低优先级）**
   - L1 已负责后端冷却/回退；L3 步骤级 `retry` 是持久化重试策略（默认 `max_retries=0`），
     但对 `llm` 步骤配置重试时仍可能重复计费；建议 `llm` 步骤默认不重试或仅在连接错误（未收到响应）时重试。

---

## L2 Agent 运行时

- **符合解耦**：模型调用不重试（`docs/explanation/design.md` 明确避免与 L1 回退重复计费）；工具执行/MCP/上下文压缩/运行记录均在 L2 内，无工作流/应用逻辑。
- **工具与沙箱**：Docker 沙箱用于 stdio MCP Server；已补充受控 `test_runner` MCP Server（`run_tests`）供 L4 委托运行 pytest/python/unittest。
- **示例工具重叠**：`examples/mcp/calc_server.py` 与 L3 内置 `add/echo` 重叠（仅示例/测试用，可接受）。
- 前一轮已修复：`POST /v1/runs` 请求体无 `trace_id` 时回落请求头 `X-Trace-Id`。

---

## L1 模型网关

- **符合解耦**：多后端路由、冷却、1 级回退、Key/限流/配额、用量/成本、Trace 集中在 L1，未重复实现上层 Agent/工作流逻辑。
- 前一轮已修复：`X-Trace-Id` 透传到 OpenAI 兼容后端（非流式 + 流式），修复 L1→L0 trace 断裂。
- 本轮已修复：非流式成功响应增加 `X-Cost-Usd` 头，供上层复用成本口径，避免 L4 重复维护单价表。
- **已知边界**：流式响应在流结束前无法预知成本，未带 `X-Cost-Usd`；如需流式成本可由调用方查询 `/admin/usage`（按 `trace_id`）。

---

## L0 推理引擎

- **符合解耦**：只做模型推理/连续批处理/OpenAI 工具调用协议，不执行工具、不做路由/计费；Trace/用量按统一契约落盘。
- 已修复：`/v1/models` 返回的模型 ID 原先硬编码为 `qwen3-0.6b`，现由 `--model` 目录名推导（默认仍为 `qwen3-0.6b`，单测兼容）。
- 已修复：L4→L3→L2→L1 逐层传递 `X-Parent-Span-Id`（L2/L3 入口同时支持请求体 `parent_span_id` 回退），
  各层事件带自身 `span_id` 与父事件 `parent_id`；L0 读取该头写入 `parent_id`，全链路 Trace 现可按 `parent_id` 连成调用树
  （实测 L4 task → L3 run/step → L4 profile/step/llm → L1 → L0 全部父链闭合）。

---

## 独立运行整改（2026-12-27，解耦复审）

| # | 问题 | 整改 | 验证 |
|---|---|---|---|
| 1 | L4 无本地编排模式，强依赖 L3 编排实现 | 抽出通用编排端口 `TaskOrchestrator`（`port.py`），L3 实现下沉为 `orchestrator.py` 适配层；新增 `LocalTaskOrchestrator` 进程内适配器；`AICODING_ORCHESTRATOR_MODE=local\|l3` 切换；L3 工作流 ID、L2 沙箱工具名可在适配层配置替换。各层仍只按通用 HTTP 契约接入/放出，未引入额外鉴权 | L4 89 passed，含 local 模式、内部回调无鉴权、L3 适配器映射与工作流 YAML 校验 |
| 2 | L1 出厂启用 `l0-local`，默认路由绑死 L0 | 预设与 `gateway.toml` 全部 `enabled=false`；支持 `AICODING_L0_URL`；`scripts/up.sh` 显式写库启用本地后端 | L1 83 passed |
| 3 | L4 `gateway_key` 默认 `default_key` 占位 | 配置、docker-compose、部署脚本、评测脚本统一改为空默认值 | L4 89 passed |
| 4 | L4 沙箱写死 `test_runner.run_tests`；L4→L3 工作流 ID 硬编码 | 新增 `AICODING_SANDBOX_TOOL`、`AICODING_L4_WORKFLOW_DIRECT`/`APPROVAL` | L4 单测覆盖 |
| 5 | L0 `ServerConfig.served_model_name` 死配置、Trace `model` 写死 | 移除硬编码默认，Trace `model` 与 `/v1/models` 统一由实际加载模型目录名推导 | L0 57 passed |
| 6 | Trace `kind` 白名单与 `ts` 格式各层不一致 | L2/L3 补 `app_task`；L4 `ts` 统一秒级 UTC `...Z`；各层 `.env` 注释明确 `../traces` 按层目录解析 | L2 170 / L3 221 / L4 89 passed |
| 7 | ops 服务清单与 admin 微模块耦合 | `ops/proxy.py` 支持 `AICODING_OPS_SERVICES`（JSON 数组）覆盖；admin 微模块 store/路由常量下沉 `shared/`，`host/` 改为兼容重导出，零 `@/host/*` import | `npm run build` 通过，`ops/proxy.py` 清单加载验证 |

契约更新见 [`docs/integration.md`](../integration.md#环境变量约定独立运行模式默认值微服务模式由-nacos-下发)。

---

## 跨层解耦复核

- **代码依赖**：L0–L5 之间无跨层 Python import，全部通过 HTTP + 环境变量契约交互（各层独立 `.venv` / git 仓库）。
- **独立运行**：L0 无依赖；L1 默认无启用后端；L2/L3/L5 可直连任意兼容 endpoint 或 mock；L4 在 `local` 模式下脱离 L3 独立运行。
- **可替换性**：L4 核心只依赖 `TaskOrchestrator` 端口；L3/Local/自定义编排只需替换适配器。跨层接入/放出均为通用 HTTP + 环境变量契约，不做层间鉴权扩展（当前仅 L1 数据面有 API Key）。
- **刻意重复的样板**：每层各自实现 Trace JSONL writer 与最小 OpenAI HTTP 客户端——这是为了独立部署与解耦，不属于功能重复。
- **需要避免的重复**：L4 的任务状态机/审批 ↔ L3、L4 本地沙箱 ↔ L2、L4 成本折算 ↔ L1（已修复）、L3 内置工具 ↔ L2 MCP（保留离线降级）。
