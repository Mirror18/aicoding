# aicoding

> 从推理引擎到评测飞轮的自研 AI 全栈工程。

本仓库按层级自下而上构建一套可运行、可演示、可度量的 AI 系统：从最底层的 LLM 推理引擎出发，
逐层向上搭建模型网关、Agent 运行时、工作流编排、应用与知识层，最终以评测飞轮闭环。
**每一层都独立可运行、独立可交付**，不依赖上层是否完成。

## 规划范围

本期规划 **做到 L5**，按层级顺序推进：`L0 → L1 → L2 → L3 → L4 → L5`。
L6–L8 作为远期展望记录在案，不纳入本期计划。

## 全景图（L0–L8）

```
L8 组织与治理     数字员工、审批流、成本归属、合规审计
L7 协议与市场     A2A、Agent Registry / 身份授权、Agent 市场、MCP+A2A 网关
L6 RL/后训练环境  RL 环境、reward verifier、合成数据
L5 评测飞轮       Trace 采集 → 评测集 → 自动评测 → 回归门禁 → 优化建议
L4 应用与知识     Deep Research / Coding Agent / 多知识空间 RAG
L3 工作流编排     Durable 执行、checkpoint/恢复、HITL 审批、重试、定时
L2 Agent 运行时   Agent loop、MCP 工具调用、沙箱执行、上下文压缩、记忆
L1 模型网关       多后端路由、限流配额、语义缓存、成本统计、OTel 追踪
L0 推理引擎       模型加载、KV Cache 分页、continuous batching、prefix cache、Triton kernel、OpenAI API
```

## 各层说明

### L0 推理引擎（起点）

从零实现 LLM 推理引擎，不依赖 vLLM / llama.cpp 等现成推理框架，Ollama / llama.cpp / vLLM 作为基线对照。

- **技术点**：模型加载（safetensors + tokenizer + chat template）、PagedAttention / block manager / block table、
  prefix caching、抢占与重算、continuous batching + chunked prefill 调度、自写 Triton KV cache 与 attention kernel、
  采样（temperature / top-p / top-k）、流式输出、OpenAI 兼容 API（按需补齐原生 `tools` / `tool_calls` 工具调用）
- **目标模型**：Qwen3-0.6B（后续可扩 1.7B）
- **交付**：可运行引擎 + OpenAI 兼容 API + benchmark 报告（吞吐 / TTFT / 显存，对比 Ollama、llama.cpp、vLLM 与 HF 基线）
  + 中文设计文档 + 接入 Pi 作为本地模型
- **周期**：6–8 周

### L1 模型网关

在 L0 之上提供统一模型入口，屏蔽本地引擎与云端 API 的差异。

- **技术点**：多后端路由（L0 引擎 / Ollama / 云端 OpenAI 兼容 API）、限流与配额、语义缓存、成本统计、
  OpenTelemetry 追踪、失败回退
- **交付**：统一 OpenAI 兼容网关 + 管理 API + 用量与成本报表
- **周期**：2–3 周

### L2 Agent 运行时

- **技术点**：Agent loop（ReAct / Plan-Execute）、工具调用（MCP 协议）、Docker 沙箱执行、上下文压缩与管理、会话记忆
- **交付**：可运行的 Agent 运行时 + 工具接入 + 沙箱隔离 + 会话与记忆
- **周期**：3–4 周

### L3 工作流编排

- **技术点**：Durable 执行、任务 checkpoint 与断点续跑、失败重试、人工审批（HITL）、定时调度、确定性回放
- **交付**：工作流引擎 + 可视化/CLI 编排 + 审批与恢复能力
- **周期**：3–4 周

### L4 应用与知识层

用下面四层的能力串出一个端到端应用（候选：Deep Research Agent / Coding Agent / 多知识空间 RAG 助手）。

- **技术点**：任务规划、检索与证据管理、结构化引用、多步迭代、成本控制
- **交付**：可演示应用 + 腾讯云部署 + 演示视频
- **周期**：2–4 周

### L5 评测飞轮

让前面所有工作「可证明有效」的闭环。

- **技术点**：Trace 采集、评测集沉淀（真实 badcase 转回归用例）、自动评测（工具选择准确率 / 任务完成率 /
  引用正确率 / LLM-as-judge）、回归门禁、瓶颈定位与优化建议
- **交付**：评测 runner + 评测报告 + 回归门禁（可接 CI）
- **周期**：2–3 周

### L6–L8 远期展望（不在本期）

- **L6 RL/后训练环境**：RL 环境、reward verifier、合成数据（当前 8G 显存只做环境与数据，不碰训练）
- **L7 协议与市场**：A2A、Agent Registry / 身份授权、Agent 市场、MCP+A2A 网关
- **L8 组织与治理**：数字员工、审批流、成本归属、合规审计

## 推进原则

1. **按层推进，每层收口再做下一层**：一层没达到验收标准，不开下一层。
2. **每层独立可运行、可演示、可交付**：不出现「只有全部做完才有价值」的情况。
3. **每层只做 MVP**：明确 non-goals，不追求覆盖全部模型 / 全部协议 / 全部功能。
4. **对外统一接口**：每层提供 OpenAI 兼容或标准 HTTP API，方便上下层对接。
5. **有对比、有数据**：性能与效果必须用 benchmark / 评测报告说话，不靠主观描述。
6. **可随时停下**：完成任意一层都是完整作品，可以随时暂停或调整后续计划。

## 里程碑

| 阶段 | 内容 | 周期 | 验收 |
|---|---|---|---|
| M0 | 仓库与文档基线 | — | README、边界文档、ADR |
| M1 | L0 推理引擎 | 6–8 周 | 引擎跑通 + benchmark + 文档 + Pi 接入 |
| M2 | L1 模型网关 | 2–3 周 | 多后端路由 + 配额 + 缓存 + 成本 |
| M3 | L2 Agent 运行时 | 3–4 周 | Agent 调用 MCP 工具 + 沙箱隔离 |
| M4 | L3 工作流编排 | 3–4 周 | 长任务断点续跑 + 审批 |
| M5 | L4 应用与知识层 | 2–4 周 | 端到端演示 + 部署 |
| M6 | L5 评测飞轮 | 2–3 周 | 评测报告 + 回归门禁 |

## 技术栈

| 层 | 主要技术 |
|---|---|
| L0 | Python 3.12、PyTorch、Triton、FastAPI、safetensors、transformers（仅 tokenizer/config） |
| L1 | Python、FastAPI、PostgreSQL（Flyway schema `l1`）、Redis、OpenTelemetry |
| L2 | Python、MCP SDK、Docker SDK、PostgreSQL（asyncpg / Flyway schema `l2`） |
| L3 | Python、PostgreSQL（asyncpg / Flyway schema `l3`）、RabbitMQ |
| L4 | Python、Vue 3（前端）、PostgreSQL + pgvector（Flyway schema `l4`）、RabbitMQ、Docker Compose |
| L5 | Python、文件型评测报告、OpenTelemetry、CI（GitHub Actions） |

## 目录结构

每层一个独立子项目文件夹，根目录只放总纲与跨层文档：

```
aicoding/
├── README.md                      # 本文件：全景图与路线规划
├── docs/adr/                      # 跨层架构决策记录
├── docs/integration.md            # 层间接口与串联契约（端口/API/环境变量/Trace/冒烟）
├── docs/layer-replacement-guide.md# 各层功能核心与成熟项目替换方案（含 L4 定位）
├── L0-inference-engine/           # L0 推理引擎
│   └── BOUNDARY.md                #   最小 MVP 边界
├── L1-model-gateway/              # L1 模型网关
│   └── BOUNDARY.md
├── L2-agent-runtime/              # L2 Agent 运行时
│   └── BOUNDARY.md
├── L3-workflow-orchestration/     # L3 工作流编排
│   └── BOUNDARY.md
├── L4-application-knowledge/      # L4 应用与知识层
│   └── BOUNDARY.md
└── L5-eval-flywheel/              # L5 评测飞轮
    └── BOUNDARY.md
```

每个子项目的 `BOUNDARY.md` 定义该层的最小 MVP 边界（必须做 / 不在 MVP 内 / 验收标准 / 前置依赖 / 交付物 /
层间契约），开工时在该目录内建代码与自己的 `docs/`。

六个最小 MVP 不仅能各自独立跑起来，还能按 `L0 → L1 → L2 → L3 → L4` 真实串联，L5 环绕 L2/L3 做评测：
端口、API、环境变量、Trace 格式与端到端冒烟验收统一见 [`docs/integration.md`](docs/integration.md)。
各层功能核心、成熟项目替换入口与 L4 定位说明见 [`docs/layer-replacement-guide.md`](docs/layer-replacement-guide.md)。

## 本地一键启动（含 VS Code）

```bash
./start-all.sh          # 启动基础设施(PostgreSQL+pgvector/Redis/RabbitMQ)+Flyway 迁移+L0–L4+Web(:8080)
./scripts/down.sh       # 停止 L0–L4/Web（加 --all 同时停止基础设施容器）
./scripts/smoke.sh      # 全链路冒烟（7 项验收）
```

> 存储架构：所有有状态层共用 PostgreSQL 库 `aicoding`，按层隔离 schema（`l1`–`l4`），
> 迁移由 Flyway 按层自动检测执行（`scripts/db-migrate.sh` / `scripts/infra-up.sh`）；
> 限流缓存用 Redis，异步通信用 RabbitMQ，向量检索用 pgvector。

- 日志在 `.run/logs/`，环境变量写入 `.run/env.sh`（shell）与 `.run/env`（dotenv）；
- VS Code：打开仓库根目录，`终端 → 运行任务` 可选择「全部启动 / 全部停止」或单独启动 L0–L5 + Web；
  「运行和调试」提供 `L0–L4` 各层与 L4 Web 前端（Vite）Debug 配置、Chrome 打开入口与「全部启动（Debug: L0–L4 + Web）」复合配置
  （L2–L4 需先设置环境变量 `AICODING_GATEWAY_KEY`，或直接用任务启动）。

## 非目标

- 不做模型训练与微调（L6 只做环境与数据）
- 不做多卡 Tensor Parallel / 分布式推理（L0 先单卡）
- 不追求兼容所有模型架构（先 Qwen3 系列）
- 不做生产级 HA / 多租户计费（各层按 MVP 收口）

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-25 | 初始化仓库，确定 L0–L8 全景图与「本期做到 L5」的层级推进计划 |
| 2026-12-25 | 改为六个子项目文件夹结构（L0–L5 各一个目录），每层写入 `BOUNDARY.md` 最小 MVP 边界 |
| 2026-12-25 | 新增 `docs/integration.md` 层间串联契约；各层 `BOUNDARY.md` 补「层间契约」小节 |


## 统一管理后台（2026-12-27 新增）

全层级控制面已收敛到根目录 [`admin/`](admin/README.md)（Vue 3 + Vite + TypeScript + TailwindCSS + Pinia + GitHub Primer 风格）：

- **Host Portal（:8080）**：全景微服务拓扑、全链路 Trace 瀑布流、全局运维控制台（一键冒烟测试）、端点与凭据配置；
- **自包含微模块**：L0 性能与流式 Playground / L1 渠道与 Key 管理 / L2 Agent 调试与 MCP 工具 / L3 DAG·审批·断点续跑·调度 /
  L4 知识空间与 RAG Inspector / L5 评测雷达与基线 Diff；支持 `admin/scripts/dev-standalone.sh <layer>` 独立启动；
- **后端能力**：SQLite 彻底退役统一 PostgreSQL；L1 动态渠道 CRUD + 连通性探测 + 主流模型预设 + 权重轮询 + Anthropic 适配；
  各层控制面 API（L0 指标、L2 cancel/MCP、L3 timeline、L4 reindex、L5 报表服务、Trace Span Tree）；
- **运维代理**：`ops/proxy.py`（:8090）提供 `/ops/status`、`/ops/logs/{layer}` 与流式 `POST /ops/smoke`。

```bash
./scripts/up.sh                      # 拉起 L0–L5 + ops 代理
cd admin && npm install && npm run build
./scripts/dev.sh                     # 全局宿主后台 :8080（自动确保 ops 代理在线）
./scripts/dev-standalone.sh l1 8081  # 仅 L1 独立后台
```

详细交付记录见 [`docs/reports/`](docs/reports/)，任务规划执行状态见
[`docs/plans/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md`](docs/plans/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md)。
