# 各层功能核心与可替换方案

> 目标：明确 L0–L5 每层「不可替代的功能核心」「对外原生契约」「可替换为哪些成熟项目」「替换时改哪里」，
> 并解释 L4 的定位与「替换」在本项目中的确切含义。
> 外部统一入口、平台鉴权/规范化与 Nacos 配置见 [`docs/api-conventions.md`](api-conventions.md) 与 [`docs/api-inventory.md`](api-inventory.md)；
> 层间原生契约见 [`integration.md`](integration.md)，解耦整改记录见 [`architecture-audit.md`](archive/architecture-audit.md)。

> **口径**：每层都是独立可运行、可整体替换的节点（可替换为 GitHub 上提供相同能力的成熟项目）。
> 替换约束是**该层自己的原生对外契约**，不是平台包络；平台鉴权与入参/出参规范化统一由 `api-gateway` 完成，
> 唯一例外是 L1 数据面 `sk-aic-*` 鉴权/计量——这是 L1 层内能力，替换 L1 时不可绕过。
> 内部地址与配置由 Nacos 统一下发，禁止硬链接与硬配置。

## 0. 先厘清「替换」的两种粒度

本项目分层时，每层都是一个**独立可运行节点**，对外只暴露通用 HTTP 契约或端口协议。因此「可替换」分两级：

| 粒度 | 含义 | 典型动作 | 适用层 |
|---|---|---|---|
| **整层替换** | 用成熟项目或自研新实现顶替整个层节点，上层零改动 | 改部署地址 / 环境变量 / 一个后端配置项 | L0、L1、L2、L5 |
| **层内可插拔点替换** | 保留本层核心，换掉某个适配层或组件实现 | 实现一个已有端口 / 换一个适配器文件 | L3（存储、步骤）、L4（编排、检索、沙箱、Profile）、L5（Target、Scorer） |

**共同前提**：对外契约不变（协议、端点形态、Trace 事件格式），不引入跨层 import，
不绕过能力归属层（模型调用归 L1、工具/沙箱归 L2、长任务编排归 L3），
不新增层间鉴权；L1 数据面 `sk-aic-*` 鉴权/计量是 L1 自身契约，替换时必须保留；
平台鉴权与规范化由 `api-gateway` 承担，内部地址与配置由 Nacos 下发。

---

## 1. 总览

| 层 | 功能核心（本项目自研价值） | 对外契约 | 整层替换 | 成熟替代项目 |
|---|---|---|---|---|
| L0 推理引擎 | PagedAttention / block manager、continuous batching + chunked prefill、Triton KV write kernel、Qwen3 模型与采样 | `/v1/chat/completions`、`/v1/models`、`/healthz` | ✅ 直接换 `base_url` | vLLM、SGLang、Ollama、llama.cpp |
| L1 模型网关 | 多后端路由与冷却回退、API Key 鉴权、限流配额、用量成本、渠道 CRUD | OpenAI 兼容 `/v1/*` + `/admin/*` | ✅ 上层只认 `AICODING_GATEWAY_URL/KEY` | LiteLLM、One API、new-api、APISIX |
| L2 Agent 运行时 | Agent loop（native tool_calls / react_text）、上下文压缩、工具权限、MCP stdio/HTTP/Docker 沙箱 | `POST /v1/runs`、`GET /v1/runs*` + CLI | ✅ 上层只认 `AICODING_AGENT_URL` | OpenAI Agents SDK、LangGraph、Claude Agent SDK |
| L3 工作流编排 | Durable 状态机/checkpoint、幂等、审批挂起恢复、cron、表达式与并行分支 | `/v1/workflows*`、`/v1/runs*`、`/v1/schedules*` | ⚠️ 需写适配层 | Temporal、Airflow、Prefect、n8n |
| L4 应用与知识 | Kernel-Profile 统一内核（知识空间、证据池与反幻觉校验、三应用 Profile、SSE 与成本透明） | `/v1/spaces*`、`/v1/apps/*`、`/v1/tasks*` | ⚠️ 见 §6：无单一等价项目 | 组件级替换见 §6.3；产品级替代见 §6.4 |
| L5 评测飞轮 | Trace 采集、Suite 执行、工具/任务/引用/Judge 四维评分、基线门禁、报告 | `eval run` CLI + `:8500` 报表服务 | ✅ `--target` 指向任意目标 | Promptfoo、Ragas、DeepEval、Braintrust |

---

## 2. L0 · 推理引擎

**核心**：从零实现的推理内核（`engine/`、`cache/`、`model/`、`api/`，约 2900 行），不依赖 vLLM/llama.cpp 做推理；对外是标准 OpenAI 兼容 API。

**整层替换成成熟项目**（最常见）：

```bash
# 以 vLLM 为例，只需让 L1 的后端指向它
[[backends]]
name = "l0-local"          # 名称可保留，上层不感知
type = "openai_compat"
base_url = "http://<vllm-host>:8000/v1"
models = ["Qwen/Qwen3-0.6B"]
enabled = true
```

- **上层改动**：0。L1 走 `OpenAICompatClient`，L2–L5 只认 L1。
- **需注意的 L0 特化行为**：`/no_think` 前缀与 `<tool_call>` 文本工具协议属于 Qwen3 特化；换成 vLLM 后由 L1 后端适配或上游模型模板消化，不影响上层。
- **Trace 改动**：L0 的 `api/trace.py` 是薄写入器，迁移到独立 trace-service 时只改这一个文件。

**候选**：vLLM（吞吐/连续批处理最成熟）、SGLang（前缀缓存强）、Ollama / llama.cpp（轻量本地基线）。

---

## 3. L1 · 模型网关

**核心**：多后端路由 + 冷却回退、Key 签发/校验/吊销、每 Key 限流与每日配额、用量与成本统计、渠道 CRUD 与预设。
**L1 数据面 `sk-aic-*` 鉴权/计量是本层不可替代的契约**，替换 L1 时必须保留（平台鉴权不替代它）。

**整层替换**：L2–L5 与 admin 只依赖 OpenAI 兼容 `/v1/chat/completions`（含 `sk-aic-*` Key）、`/v1/models` 及 L1 扩展能力；
地址与 Key 由 Nacos `l1.yaml` 下发（`AICODING_GATEWAY_URL`/`AICODING_GATEWAY_KEY` 为独立运行等价项）。

**替换时必须保留的兼容面**：

| 能力 | 归属 | 替换要求 |
|---|---|---|
| `sk-aic-*` 数据面鉴权、限流/配额、用量与成本 | L1 层内 | 不可绕过；新网关必须提供等价 Key 生命周期与计量 |
| `X-Cost-Usd` 响应头 | L1 层内 | L4 优先读该头避免重复维护单价表；新网关需回传，或由转换层补 |
| Trace 上报 | 平台横切 | 微服务模式由 Nacos `common.yaml` 下发 `db`，直写 PG `traces.spans`；admin 查询经 `api-gateway` → `trace-service`，不再依赖 L1 `/admin/traces*` |

**新增模型能力的替换兼容面**（均属 OpenAI 兼容网关通用能力，非 L1 特有业务逻辑；换 LiteLLM / One API 时按下表对应）：

| 新增能力 | 在 L1 中的定位 | 替换为 LiteLLM / One API 时要补什么 |
|---|---|---|
| `POST /v1/embeddings` | 嵌入生成路由/计费/模型类型 | LiteLLM、One API 原生支持；确认 backend `models` 包含 embedding 模型及 embedding 单价 |
| `/v1/models` 带 `context_length` / `max_output_tokens` | 模型能力元数据 | 映射到 LiteLLM `model_info` 的 `max_input_tokens` / `max_output_tokens`；**L4 必须做「读不到就回退配置 `AICODING_MODEL_CONTEXT_WINDOW` / 默认值」的降级** |
| `POST /v1/count_tokens` | 按模型精确算 token 数 | 非 OpenAI 标准端点；LiteLLM 用 `token_counter`，不暴露时 **L4 退回本地估算**（`AICODING_TOKENIZER=local`） |
| `POST /v1/rerank` | cross-encoder 重排与 NLI 支持分 | LiteLLM 支持 rerank；L1 内部按 `type=rerank` 后端适配各家字段，**对外统一返回 `{results:[{index, relevance_score}]}`**，L4 只认这个归一化契约 |

**L4 侧强制约定（避免写死在自研 L1 上）**：以上四项全部走「**能力探测 + 可降级**」——启动/首次调用时探测能力，探测不到就用配置/本地兜底，不得让 L4 因 L1 缺端点而直接失败。

**降级不得静默**：每一次兜底/降级分支必须输出结构化 `warning` 日志（含 `event="degrade"`、`component`、`reason`、`fallback`、`trace_id`），并写一条 `kind="tool"` 的 Trace 事件（`name="degrade.<component>"`）与在结果/步骤 `output_payload` 里标 `degraded` 字段；同一原因首次打 INFO 一次性日志、后续降 DEBUG，避免刷屏。
**例外（不可兜底的场景）**：embedding 生产环境默认不静默回退哈希向量，需显式 `AICODING_ALLOW_HASH_FALLBACK=true` 才允许（避免“指数退化成词面匹配”而无人察觉）。

**层内可插拔点**：`gateway/backends/base.py::BackendClient` 是后端适配协议；新增一种上游协议只需加一个 `backends/*.py`，不动路由/鉴权/计费。

**候选**：LiteLLM（OpenAI 兼容代理，最接近）、One API / new-api（渠道与 Key 管理完整）、APISIX（若侧重网关侧限流与路由）。

---

## 4. L2 · Agent 运行时

**核心**：`loop.py` 的 ReAct/native tool_calls 循环、`context.py` 上下文压缩、`policy.py` 工具权限、`mcp/`（官方 MCP SDK stdio/Streamable HTTP + Docker 沙箱）、`runner.py` 运行记录与 Trace。
模型调用走 `agent_runtime/llm.py`，指向任意 OpenAI 兼容端点（`AICODING_GATEWAY_URL`）。

**整层替换**：上层只依赖 `POST /v1/runs`（`{task, tools_allow?, tools_deny?, max_turns?, trace_id?, async_mode?}` →
`{run_id, status, final_answer, tool_calls[], usage, trace_id}`）、`GET /v1/runs*`、`POST /v1/runs/{run_id}/cancel`
与 MCP 管理端点 `GET /admin/mcp/tools`、`POST /admin/mcp/tools/{server}/{tool}/probe`。

- L3 `steps/agent_step.py` 调 `{AICODING_AGENT_URL}/v1/runs`
- L4 `clients/l2_agent.py` 与 `apps/coding/sandbox_runner.py` 调 `/v1/runs`
- L5 `runner/targets/agent.py` 调 `/v1/runs`

因此换用 Agents SDK / LangGraph 实现时，包一层 HTTP 适配，实现上述端点即可，L3/L4/L5 零改动。

**层内可插拔点**：MCP Server 列表与沙箱镜像/资源限制全在 `agent.toml`；`test_runner` 工具名由上层 `AICODING_SANDBOX_TOOL` 配置。

**候选**：OpenAI Agents SDK、LangGraph、Claude Agent SDK；沙箱可换 E2B / gVisor 容器。

---

## 5. L3 · 工作流编排

**核心**：`engine/`（状态机、durable 执行、崩溃恢复）、`idempotency/`（幂等键）、`steps/`（llm/agent/tool/approval/condition/parallel 执行器）、`parser/`（YAML/表达式/模板）、`scheduler/cron.py`。
`store/base.py::WorkflowStore` 是存储抽象，`steps/base.py::StepContext` 是步骤执行上下文。

**为什么不能「换 URL 就替」**：L3 与 L4 之间存在**双向契约**，不是单纯的下游 HTTP 服务：

```
L4 注册工作流 YAML ──▶ L3
L3 tool 步骤 HTTP 回调 ──▶ L4 /internal/orchestration/tasks/{execute,finalize}
```

Temporal / Airflow 等工作流引擎没有「回调 L4 `/internal/*`」的内置语义，因此需要一个**适配层**把 L4 的通用编排端口映射到新引擎的活动/任务定义。

**替换入口（唯一改动点）**：`L4-application-knowledge/app_server/core/orchestrator/`

| 文件 | 职责 | 替换动作 |
|---|---|---|
| `port.py` | 通用端口 `TaskOrchestrator`、`OrchestrationOutcome`、`WORKFLOW_DIRECT/APPROVAL` | 不动（L4 核心契约） |
| `orchestrator.py` | **L3 适配器**：逻辑模式→L3 工作流 ID 映射、注册 YAML、HTTP 转换 | 新增 `temporal_orchestrator.py` 等实现同一端口 |
| `local_orchestrator.py` | **进程内适配器**：`AICODING_ORCHESTRATOR_MODE=local` 时脱离 L3 独立运行 | 可作为写新适配器的模板 |
| `task_manager.py` | 只依赖端口，按 `orchestrator_mode` 选适配器 | 不动 |

同时 L5 的 `runner/targets/workflow.py` 是 L3 目标适配器；若工作流目标也换引擎，在此新增对应 Target 即可（`BaseTarget` 抽象不变）。

**层内可插拔点**：`WorkflowStore` 换存储实现；`steps/base.py::register_executor()` 注册自定义步骤类型；`AICODING_L4_WORKFLOW_DIRECT/APPROVAL` 覆盖工作流 ID。

**候选**：Temporal（durable 执行与幂等最贴近）、Airflow（定时与 DAG 强）、Prefect、n8n（可视化编排）。

---

## 6. L4 · 应用与知识层（重点澄清）

### 6.1 这一层到底是干什么的

L4 **不是基础设施层，而是产品交付层**。它回答的问题是：「用 L0–L3 的能力，最终给用户交付什么应用」。

本项目的 L4 采用 **Kernel-Profile 架构**（详见 `L4-application-knowledge/docs/explanation/kernel-profile-architecture.md`）：

- **Kernel（统一内核）**：多知识空间与混合检索（`spaces/`）、证据池与反幻觉校验（`evidence/`）、SSE 事件流与计量（`core/orchestrator/`、`trace.py`）、统一任务门面（`TaskManager`）。
- **Profile（三大应用形态）**：
  1. **Deep Research Agent**：主题 → 子问题规划 → 网络搜索抓取 → 证据交叉整理 → 带真实引用的长报告；
  2. **Coding Agent**：仓库/需求 → 代码检索定位 → Unified Diff → 委托 L2 沙箱跑测试 → 人工审批；
  3. **多知识空间 RAG 助手**：空间隔离 → 语义路由 + Dense/BM25 混合检索 → 带切片/行号引用的问答。

底层同构的是「知识载体、检索切分、证据溯源、执行控制、计量追踪」，L4 把它们做**一次**，三个应用共享；差异只留在各 Profile 的业务策略里。 McKinsey 式的说法：L0–L3 提供「引擎、网关、工具、工作流」，L4 提供「产品」。

### 6.2 为什么没有「一个现成成熟项目直接替换 L4」

因为 **L4 本身就是这个项目的产品目标，不是通用中间件**。

- L0 有 vLLM、L1 有 LiteLLM、L2 有 Agents SDK、L3 有 Temporal、L5 有 Promptfoo——这些都是**通用能力层**，业界已有标准产品。
- L4 是「用这些能力拼出 Deep Research + Coding Agent + 多空间 RAG + 统一证据池」这个**具体业务系统**。市场上不存在与本项目 Kernel-Profile 语义等价的单一开源项目；如果存在，那它就不是可替换的组件，而是另一个产品选型了。

所以上一轮说的「L4 可替换」，**指的不是「拿一个现成项目整个顶替 L4」**，而是下面两种含义：

1. **层内组件可替换为成熟项目**（§6.3）——L4 的内核与 Profile 由多个可插拔部件组成，每一块都能换成业界成熟方案；
2. **编排/模型/沙箱等能力已委托下层，适配器可自由替换**——L4 核心只依赖端口，不绑定具体 L1/L2/L3 实现。

### 6.3 L4 组件级替换清单（实际可落地）

| L4 部件 | 当前实现 | 可替换的成熟项目 | 替换入口 |
|---|---|---|---|
| 模型调用与计费 | `clients/l1_gateway.py` | 委托 L1（LiteLLM / One API） | `AICODING_GATEWAY_URL/KEY`；`LLMClient` 协议 |
| 任务编排与状态机 | `core/orchestrator/orchestrator.py`（L3 适配器） | Temporal / Airflow / 进程内 | `TaskOrchestrator` 端口 + `AICODING_ORCHESTRATOR_MODE` |
| 代码测试沙箱 | `apps/coding/sandbox_runner.py`（委托 L2 `test_runner`） | E2B / Docker / gVisor | `AICODING_SANDBOX_TOOL` + `L2Sandbox` 适配文件 |
| 知识空间与向量检索 | `core/spaces/`（pgvector + `EmbeddingProvider` + BM25） | LlamaIndex、Haystack、Qdrant、Milvus、Elasticsearch | `SpaceEngine` / `embedding_provider.py` |
| Embedding | `core/spaces/embedding_provider.py`（默认 `L1EmbeddingProvider`，哈希为兜底） | BGE、text-embedding-3、L0/L1 `/v1/embeddings` | `EmbeddingProvider` 协议（pgvector 列维度随模型可配，见 `L4/migrations/V2__embedding_dim_flexible.sql`） |
| Web 搜索与抓取 | `apps/research/crawler.py`（DuckDuckGo HTML + 直抓） | SearXNG、Tavily、Firecrawl | `WebSearcher` / `AICODING_SEARCH_PROVIDER` |
| 证据池与反幻觉校验 | `core/evidence/`（EvidenceCollector、Verifier） | 这是 L4 的差异化核心，通常保留；可接入 Ragas/TruLens 做校验增强 | `EvidenceCollector` / `Verifier` |
| 应用 Profile | `apps/{rag,research,coding}/profile.py` | 新增第四类应用只需加一个 Profile | `AppProfile` 协议 + `TaskManager.register_profile()` |
| 前端工作台 | 根目录 `admin/`（Vue 3 + Pinia，微模块自包含，统一经网关访问） | Dify / Open WebUI / LibreChat 或自研其它前端 | `admin/src/modules/workspace/` 与网关暴露的 `/v1/*` REST/SSE |

### 6.4 若确实想「整层换掉 L4」

可以用产品级平台替代整个 L4，例如 **Dify / RAGFlow / Langflow**（RAG 与工作流应用）、**OpenHands / Aider**（Coding Agent）、**Glean**（企业知识检索）。但代价是：

- 失去本项目「三大应用共享一个证据池与反幻觉校验」的统一内核；
- 需要重新对接 L1/L2/L3 的契约（模型走 L1、工具/沙箱走 L2、长任务走 L3）；
- 需要重做统一 Trace 与成本口径。

**结论**：L4 的设计目标本来就是「这一层由我们自己实现」，它的可替换性体现在**端口与组件**（§6.3），而不是整层一键换成熟项目。这也是它与 L0–L3/L5 最本质的区别。

### 6.5 L4 内核能力清单与缺口

内核位于 `L4-application-knowledge/app_server/core/`（约 3900 行）。对当前三大 Profile 的最小 MVP **够用**（入库→检索→证据→LLM→校验→引用→SSE→成本/Trace 已闭合），但若要当产品级底座、且要让替换成熟组件真正成立，下列缺口需补：

**已具备的内核能力**

| 部件 | 位置 | 能力 | 边界 |
|---|---|---|---|
| 知识空间 | `core/spaces/engine.py` | 空间 CRUD、文档/代码/目录入库、切块、`content_hash` 去重、`reindex`、`tenant_id`/`is_public` | 只处理纯文本；多租户仅落字段 |
| 混合检索 | `core/spaces/engine.py` | pgvector HNSW（Dense）+ BM25，两路 min-max 归一化后 0.5/0.5 加权融合；`SearchOptions` 可覆盖权重/过滤并启用 L1 `/v1/rerank` | 查询改写与检索缓存待补 |
| 嵌入 | `core/spaces/embedding_provider.py` | 默认 `L1EmbeddingProvider`（经 L1 `/v1/embeddings` 获取语义向量），`HashEmbeddingProvider` 为离线/mock 兜底 | 维度默认 256，可按迁移配置 |
| 证据池 | `core/evidence/collector.py` | 稳定 `[n]` 编号、内存+DB 双写、原文只增不改 | `render_context()` 只按字符截断 |
| 反幻觉校验 | `core/evidence/verifier.py`、`core/evidence/entailment.py` | 格式级 `[n]` 背书 + 代码 `path:line` 行号校验；`NLIVerifier` 默认开启（走 L1 `/v1/rerank` 语义蕴含），失败降级并标 `entailment_degraded` | 降级只标注不删改 |
| 上下文预算 | `core/context_budget.py` | `BudgetedContext` 按模型窗口与优先级分配 system/证据/历史/输出预算 | 依赖 L1 `/v1/count_tokens` 能力探测 |
| 任务运行时 | `core/orchestrator/runtime.py` | 步骤生命周期、用量汇总、Trace、证据/校验门面、SSE 广播 | 经 `TaskOrchestrator` 端口对接编排后端 |
| 任务门面/事件流 | `task_manager.py`、`event_stream.py` | 任务 CRUD、状态委托编排层、SSE 订阅与历史回放 | 单进程内存事件流，历史上限 500 条 |
| 存储与客户端 | `core/store/`、`clients/` | SQLAlchemy async PG（`l4` schema 16 张表）、L1/L2/L3 契约客户端 + Mock | 客户端协议可替换 |

**待补充（按影响排序）**

| 优先级 | 缺口 | 现状 | 建议 |
|---|---|---|---|
| P2 | 检索策略扩展 | 已有 `SearchOptions` 权重/过滤与 `/v1/rerank`；缺查询改写与带索引版本缓存 | 按 Profile 需要补查询改写与检索缓存 |
| P3 | 多租户数据过滤 | `tenant_id` 仅落字段，对象级隔离由网关统一授权口径约束 | 随网关对象级授权策略统一推进 |
| P3 | 长期/会话记忆 | 仅 `chat_threads` + 最近 10 条消息 | 与 L2 记忆能力边界对齐后再做 |
| P3 | 多模态 | `chunk_text`/`tokenize` 仅处理纯文本 | 后续接成熟解析器 |

**组件替换入口**：嵌入 `core/spaces/embedding_provider.py::EmbeddingProvider`（连带 schema）；检索 `core/spaces/engine.py::search()`（维持 `RetrievedChunk` 契约）；校验 `core/evidence/verifier.py::Verifier`（维持 `VerificationReport`）；编排见 §5；模型委托 L1。

完整内核边界说明见 `L4-application-knowledge/docs/explanation/kernel-profile-architecture.md` 第四节（以本节 §6.3/§6.5 为唯一详尽清单）。

---

## 7. L5 · 评测飞轮

**核心**：`runner/targets/base.py::BaseTarget`（被测目标抽象）、`scorers/base.py::BaseScorer`（评分器抽象）、Trace 采集与 badcase 导入、基线对比与回归门禁、JSON/Markdown 报告。

**整层替换**：消费同一 Trace 目录或 Trace 查询 API，产出评测报告与门禁结论即可；上层无依赖。

**层内可插拔点**：新增被测目标实现 `BaseTarget.invoke()`；新增评分维度实现 `BaseScorer.score()`；`--target` 可指向任意 OpenAI 兼容/L2/L3/Mock 目标；`AICODING_JUDGE_MODEL` 指定 Judge 模型。

**候选**：Promptfoo（回归门禁与 CI）、Ragas / DeepEval（RAG 指标）、Braintrust（评测平台）。

---

## 8. 横切服务的替换

Trace 与文件存储由平台 `trace-service` / `storage-service` 承担，各层通过 Nacos `common.yaml` 下发的开关接入；
它们不属于 L0–L5 任何一层，也不改变各层原生契约（详见 [`integration.md`](integration.md) §6 与 [`docs/api-inventory.md`](api-inventory.md) §1）：

| 横切能力 | 微服务形态 | 独立运行兜底 | 各层改动 |
|---|---|---|---|
| Trace | `AICODING_TRACE_BACKEND=db` 直写 PG `traces.spans`；`trace-service` 经网关提供查询/Tree/导出 | `file`（JSONL） | 换薄写入器出口，事件格式与 `trace_id`/`parent_id` 传播规则不变 |
| 文件/产物 | `AICODING_STORAGE_BACKEND=service` 写 `storage-service`（SeaweedFS + PG 元数据） | `local` 本地目录 | 换 `platform_bridge/storage_client.py` 后端，失败降级并告警 |
| 管理后台 | `admin/` 统一经 `api-gateway` 访问，无直连内部服务 | standalone 单模块调试 | 端点由 Nacos 与登录态提供，不硬编码 |

**关键点**：各层 Trace 写入器是「同一契约的多个独立出口」，不是多套 Trace 功能；切换出口目标即可，事件格式不变。

---

## 9. 替换时的契约检查清单

无论替换哪一层，逐项核对以下内容（定义见 [`integration.md`](integration.md)）：

- [ ] **协议与端点**：OpenAI 兼容 `/v1/*` 或本层 REST 契约形状一致（含流式 SSE、`X-Trace-Id` 响应头）
- [ ] **配置**：保留 `AICODING_GATEWAY_URL/KEY`、`AICODING_AGENT_URL`、`AICODING_WORKFLOW_URL` 等契约变量，微服务模式下由 Nacos `<layer>.yaml` 下发，无硬链接
- [ ] **Trace 事件**：`ts`（秒级 UTC `...Z`）、`trace_id`/`span_id`/`parent_id` 透传、`kind` 白名单（含 `app_task`）
- [ ] **能力归属**：模型调用经 L1、工具/沙箱经 L2、长任务编排经 L3；不跨层直连 L0，不重建下层能力
- [ ] **L1 特例**：替换 L1 时保留 `sk-aic-*` 数据面鉴权、限流/配额、用量与成本、`X-Cost-Usd`
- [ ] **平台边界**：不引入层内 JWT/RBAC/租户校验与平台包络；外部请求一律经 `api-gateway`
