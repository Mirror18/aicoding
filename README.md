# AICoding

> **从推理引擎到评测飞轮的自研 AI 全栈工程**
>
> L0–L5 六层独立可运行、可整体替换；外加统一微服务平台底座与双轨前端控制台。
> 不是调用 API 拼出来的 demo，而是从 PagedAttention、Triton Kernel 到 Agent 运行时、Durable 工作流、评测闭环逐层自建的可复现系统。

<p align="left">
  <img alt="Python" src="https://img.shields.io/badge/Python-3.11%2B-00F0FF?style=flat-square&logo=python&logoColor=white">
  <img alt="Java" src="https://img.shields.io/badge/Java-21-FF2E97?style=flat-square&logo=openjdk&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/Vue%203%20%C2%B7%20TypeScript-39FF14?style=flat-square&logo=vuedotjs&logoColor=white">
  <img alt="PyTorch" src="https://img.shields.io/badge/PyTorch%20%C2%B7%20Triton-9D4EDD?style=flat-square&logo=pytorch&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL%20%C2%B7%20pgvector-336791?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="Nacos" src="https://img.shields.io/badge/Nacos%20%C2%B7%20RabbitMQ%20%C2%B7%20Redis-0B1220?style=flat-square&logo=apache&logoColor=00F0FF">
</p>

---

## 目录

- [为什么做这个项目](#为什么做这个项目)
- [核心亮点](#核心亮点)
- [运行截图](#运行截图)
- [架构全景](#架构全景)
- [分层详解（L0–L5）](#分层详解l0l5)
- [平台底座与前端控制台](#平台底座与前端控制台)
- [三条核心工程裁决](#三条核心工程裁决)
- [快速启动](#快速启动)
- [验证与质量门禁](#验证与质量门禁)
- [仓库结构](#仓库结构)
- [文档导航](#文档导航)
- [非目标与远期路线](#非目标与远期路线)

---

## 为什么做这个项目

主流 Agent 框架把「模型推理 → 网关 → 工具执行 → 工作流 → 评测」藏在黑盒里，一旦某层出问题，很难判断是 KV Cache 调度、网关路由、MCP 沙箱、状态机 checkpoint，还是评测回归门禁。

AICoding 的选择是**把每一层都自己实现一遍，并用清晰的边界把它们接起来**：

1. **每层都是独立子仓库**：自带 `BOUNDARY.md` / `ARCHITECTURE.md` / `CONVENTIONS.md`、独立测试、独立启动方式；层与层之间只依赖显式契约，可拿 GitHub 上的成熟实现（vLLM、LiteLLM、Temporal、Langfuse 等）整层替换。
2. **不把平台约定污染进层内实现**：鉴权、统一包络、错误码、限流头归平台网关；各层保留原生 OpenAI / MCP / HTTP 契约，既能独立跑，也能接入平台。
3. **用可复现的验收代替「看起来能用」**：基础设施功能级断言、OpenAPI 契约门禁、全链路 Trace 同 `trace_id` 串联、前后端全调用矩阵、前端体验治理审计，全部脚本化。

> 一句话：**复杂系统不会因为写得漂亮而可靠，只会因为能被复现而可靠。**

---

## 核心亮点

| 维度 | 实现 |
|---|---|
| **L0 真推理** | 不用 vLLM / llama.cpp / Ollama，纯 PyTorch + Triton 从零实现 Qwen3-0.6B 前向、PagedAttention KV 池、Continuous Batching、Chunked Prefill、Prefix Cache、原生 `tools` / `tool_calls` 与 `<think>` 思考协议，对外 OpenAI 兼容 API（RTX 4060 8G 单卡） |
| **L1 真网关** | 多后端动态路由容灾（冷却/重试/权重）、`sk-aic-*` API Key 鉴权与 RPM/日配额、Redis Lua 令牌桶限流、用量与成本计量、SSE 无缓冲透传、TTFT 引入仅 +7.12ms |
| **L2 真沙箱** | ReAct Agent Loop + 官方 MCP SDK（stdio / Streamable HTTP）+ Docker 沙箱（无网络/内存/CPU/PID/只读/超时）+ 工具 allow/deny 权限 + 上下文压缩 + PG 运行记录 |
| **L3 真持久化** | YAML/JSON 工作流 DSL（6 类步骤）、Step-level 原子 Checkpoint、`kill -9` 后断点续跑、幂等键、退避重试、HITL 人工审批挂起/唤醒、Cron 调度 |
| **L4 真应用** | Kernel-Profile 统一架构承载 Deep Research（子问题树+抓取+引用）、Coding Agent（Unified Diff+沙箱 pytest+审批合并）、多知识空间 RAG（混合检索+证据溯源抽屉） |
| **L5 真闭环** | Trace 采集沉淀 → 评测集 → 自动评测（tool/task/citation/judge 四维）→ 雷达图大盘 → 基线对比与回归门禁 |
| **平台横切** | Java 5 服务（`api-gateway` / `auth-service` / `trace-service` / `storage-service` / `audit-service`）+ Nacos 配置中心 + PG/Redis/RabbitMQ/SeaweedFS/Loki/Prometheus/Grafana 全套可观测 |
| **前端双轨** | Vue 3 + TypeScript 统一控制台：前台 AI 业务工作台（Workspace）与后台 L0–L5 管控中心（Console）分区隔离；MCA-Vue3 四层解耦 + AST 架构门禁 + 体验治理审计（93/100，L2） |

---

## 运行截图

以下均为本地全栈运行中的统一控制台实机截图（1440×900，由 `admin/scripts/capture-screenshots.mjs` 自动拍摄）。

### 全景拓扑与全局运维

| 全景微服务拓扑（L0–L5 实时探活 + 调用链路） | 全局统一运维（服务进程 / 基础设施 / 一键冒烟） |
|---|---|
| ![全景微服务拓扑](docs/screenshots/01-console-topology.png) | ![全局统一运维](docs/screenshots/09-ops.png) |

### 前台 AI 业务工作台（Workspace）

| 多空间 RAG 智能问答 | Deep Research 深度研究室 |
|---|---|
| ![多空间 RAG 问答](docs/screenshots/02-workspace-rag.png) | ![Deep Research 研究室](docs/screenshots/03-workspace-research.png) |

| Coding Agent 编程工作台 | 服务与功能导航目录 |
|---|---|
| ![Coding Agent 编程台](docs/screenshots/04-workspace-coding.png) | ![功能导航目录](docs/screenshots/10-directory.png) |

### 后台 L0–L5 管控中心（Console）

| L1 模型网关（渠道 / Key / 用量成本） | L3 工作流编排（DAG / 审批 / 调度） |
|---|---|
| ![L1 模型网关](docs/screenshots/05-l1-gateway.png) | ![L3 工作流编排](docs/screenshots/06-l3-workflows.png) |

| L4 知识与应用（空间 / RAG 调试 / 任务） | L5 评测飞轮（雷达图 / 基线 Diff） |
|---|---|
| ![L4 知识与应用](docs/screenshots/07-l4-knowledge.png) | ![L5 评测飞轮](docs/screenshots/08-l5-eval.png) |

> 更多业务细节截图（RAG 证据抽屉、Deep Research 报告、Coding Agent 补丁审批）见 [`L4-application-knowledge/docs/demo/screenshots/`](L4-application-knowledge/docs/demo/screenshots/)。

---

## 架构全景

### L0–L8 演进路线（本期实现 L0–L5）

```text
L8 组织与治理     数字员工、审批流、成本归属、合规审计                    [远期]
L7 协议与市场     A2A、Agent Registry / 身份授权、Agent 市场、MCP+A2A 网关 [远期]
L6 RL/后训练环境  RL 环境、reward verifier、合成数据                     [远期]
─────────────────────────────────────────────────────────────────────────────
L5 评测飞轮       Trace 采集 → 评测集 → 自动评测 → 回归门禁 → 优化建议    [已实现]
L4 应用与知识     Deep Research / Coding Agent / 多知识空间 RAG          [已实现]
L3 工作流编排     Durable 执行、checkpoint/恢复、HITL 审批、重试、定时     [已实现]
L2 Agent 运行时   Agent loop、MCP 工具调用、沙箱执行、上下文压缩、记忆     [已实现]
L1 模型网关       多后端路由、限流配额、语义缓存、成本统计、OTel 追踪      [已实现]
L0 推理引擎       模型加载、KV Cache 分页、continuous batching、Triton    [已实现]
```

### 系统拓扑

```mermaid
flowchart TB
  UI["admin 统一控制台 :8080<br/>Workspace 工作台 / Console 管控中心"]
  GW["api-gateway :18088<br/>JWT · RBAC · 租户 · 包络 · 错误码 · 限流头 · Trace"]

  subgraph Platform["平台横切服务（Java 5）"]
    AUTH["auth-service :8180"]
    TRACE["trace-service :8600"]
    STORE["storage-service :8650"]
    AUDIT["audit-service :8660"]
    OPS["ops 代理 :8090"]
  end

  subgraph Layers["L0–L5 自研分层（各为独立子仓库）"]
    L1["L1 模型网关 :8100"]
    L2["L2 Agent 运行时 :8200"]
    L3["L3 工作流编排 :8300"]
    L4["L4 应用与知识 :8400"]
    L5["L5 评测飞轮 :8500"]
    L0["L0 推理引擎 :8000"]
  end

  subgraph Infra["基础设施"]
    NACOS["Nacos 8848<br/>业务配置唯一真相源"]
    PG[("PostgreSQL 55432<br/>pgvector + 各层 schema")]
    REDIS[("Redis 6379")]
    MQ["RabbitMQ 5672"]
    S3["SeaweedFS S3"]
    OBS["Loki / Prometheus / Grafana"]
  end

  UI -->|"统一经网关"| GW
  GW --> AUTH & TRACE & STORE & AUDIT & OPS
  GW --> L1 & L2 & L3 & L4 & L5
  L4 --> L3 --> L2 --> L1 --> L0
  L5 -.->|"采集 Trace / 评测 L2·L3"| L2 & L3
  Layers --> NACOS & PG & REDIS & MQ & S3 & OBS
```

- 完整 Mermaid 架构图（前端分层、网关边界、初始化链）见 [`docs/explanation/前后端架构图.md`](docs/explanation/前后端架构图.md)。

---

## 分层详解（L0–L5）

每层都是**独立 git 子仓库**，点击可进入各自的架构文档与启动说明。

### [L0 · 推理引擎](L0-inference-engine/) `:8000`

不依赖任何推理框架，从零实现的 Qwen3-0.6B 推理服务：

- **模型**：`model/qwen3.py` 纯 PyTorch 实现 RMSNorm、RoPE、QK-Norm、SwiGLU、GQA SDPA
- **KV Cache**：`cache/` 分页块管理 + Triton 写入 Kernel + 批量 KV 适配（768 blocks × 16 tokens = 12288 上下文）
- **调度**：`engine/scheduler.py` Continuous Batching + Chunked Prefill + Prefix Cache
- **API**：`api/app.py` OpenAI 兼容 `/v1/chat/completions`（流式/非流式）、`/v1/models`、`/v1/embeddings`、`/v1/rerank`、`/v1/count_tokens`；支持 `<think>` 思考协议与原生 `tools`/`tool_calls`
- **验收**：57 项 pytest + benchmark 吞吐/TTFT/显存对比

### [L1 · 模型网关](L1-model-gateway/) `:8100`

统一 OpenAI 兼容入口，**不做推理、不加载权重**：

- 多后端动态路由（优先级/权重/健康探测/失败冷却/自动重试），支持 L0、DeepSeek、Anthropic、Gemini、OpenAI 兼容后端
- `sk-aic-*` API Key 鉴权、RPM/日 token 配额、Redis Lua 令牌桶限流
- 用量与成本统计（`api_keys` / `backends` / `backend_models` / `backend_headers` / `usage` 五张 PG 表，Flyway 管理）
- SSE 无缓冲透传，网关引入 TTFT 仅 +7.12ms；96 项测试全绿

### [L2 · Agent 运行时](L2-agent-runtime/) `:8200`

- ReAct Agent Loop（native `tool_calls` 主路径 + `react_text` 降级）
- 官方 MCP Python SDK 接入 stdio 与 Streamable HTTP 两类 Server；会话级 allow/deny 工具权限
- Docker 沙箱隔离：无网络、内存/CPU/PID 限额、只读根文件系统、启动超时
- 上下文接近上限时截断/摘要压缩；每次运行的轮次、工具调用、token、耗时落 PG `l2` schema

### [L3 · 工作流编排](L3-workflow-orchestration/) `:8300`

让 Agent 任务**可持久化、可恢复、可审批**的 Durable Workflow Engine：

- YAML/JSON DSL，六类步骤：`llm` / `agent` / `tool` / `approval` / `condition`（受限 AST，禁 `eval`）/ `parallel`
- Step-level 原子 Checkpoint 落库，真实 `SIGKILL` 测试验证断点续跑，已完成步骤绝不重复执行
- 幂等键 `idem_<run_id>_<step_id>_<参数摘要>`、失败退避重试、HITL 审批挂起/唤醒、`croniter` 定时调度
- 221 passed

### [L4 · 应用与知识层](L4-application-knowledge/) `:8400`

基于 Kernel-Profile 统一架构的三大交付应用：

| 应用 | 核心链路 | 证据形式 |
|---|---|---|
| **Deep Research** | 复杂课题 → 子问题树 → 自适应联网抓取/本地快照回退 → 交叉验证 → 长篇 Markdown 报告 | 网页快照、引用 URL、抓取时间戳 |
| **Coding Agent** | 仓库与需求 → 上下文定位 → Unified Diff → 沙箱 pytest → 人工审批合并 | `path:line_start-line_end`、沙箱输出 |
| **多知识空间 RAG** | 空间隔离 → Dense + BM25 混合检索重排 → 结构化问答 | 文档切片 ID、置信度、证据抽屉 |

### [L5 · 评测飞轮](L5-eval-flywheel/) `:8500`

- 采集真实运行 Trace → 沉淀评测套件 → 自动评测（tool / task / citation / judge 四维加权）→ Markdown/JSON 报告
- 雷达图大盘、基线对比、低于阈值或退化时回归门禁退出码 1，形成「评测 → 优化 → 再评测」闭环

---

## 平台底座与前端控制台

### 平台服务（`platform-services/`）

| 服务 | 端口 | 职责 |
|---|---|---|
| `api-gateway` | 18088 | **唯一外部入口**：JWT 鉴权、RBAC、租户隔离、入参校验、统一包络、37 项错误码、分页归一、ETag/304、fields 裁剪、限流头、Trace 头、CORS |
| `auth-service` | 8180 | 登录/注册/refresh 令牌轮换、用户与角色管理、首次运行幂等初始化管理员 |
| `trace-service` | 8600 | 全链路 Trace 查询、树重建、导出（PG `traces.spans`） |
| `storage-service` | 8650 | SeaweedFS S3 对象存储、预签名下载 |
| `audit-service` | 8660 | 审计日志记录与导出 |
| `ops` | 8090 | 轻量运维代理：服务状态、日志尾、全链路 smoke 流式执行 |

### 前端控制台（`admin/`）

Vue 3 + Vite + TypeScript + TailwindCSS + Pinia，采用 **模块化整洁架构（MCA-Vue3）**：

- **双轨分区**：前台 `Workspace`（多空间 RAG 问答 / Deep Research / Coding Agent / 模型游乐场）与后台 `Console`（L0–L5 治理 + 全局观测 + 端点凭据），互不堆叠
- **四层解耦**：`views/` → `composables/` → `domain/` → `api/`（Adapter 防腐），`check:arch` 用 TypeScript AST 强制单向依赖，0 违规
- **自动化质量门禁**：能力清单自动发现（`discover.mjs`）、API 契约比对、Domain/Adapter 单测、Playwright 全路由矩阵、**体验治理审计**（设计 token / 状态完备性 / A11y / bundle 预算，93/100 · L2）

详见 [`admin/README.md`](admin/README.md) 与 [`docs/frontend/ux-governance-audit.md`](docs/frontend/ux-governance-audit.md)。

### 基础设施

Docker 托管的 PostgreSQL（含 pgvector）、Redis、RabbitMQ、Nacos 3、SeaweedFS、Loki + Promtail、Prometheus + Grafana + Alertmanager + exporters；所有功能级验收由 `scripts/smoke-infra.sh` 真联通断言。

---

## 三条核心工程裁决

1. **鉴权只归 `api-gateway` + `auth-service`**：前端全部请求经网关，不直连内部服务；不鉴权接口由网关白名单放行。L1 数据面 `sk-aic-*` 鉴权与计量是 L1 层内能力，替换 L1 不可绕过。
2. **入参/出参规范化归 `api-gateway`**：各层保持可被 GitHub 同类成熟项目替换的原生契约，不为平台包络改造层内实现；协议兼容路径（服务 + 路径）显式豁免。
3. **业务配置归 Nacos**：`common.yaml` + `<service>.yaml` + 服务名发现；共享 DB/Redis/RabbitMQ、模型/超时/限流/Trace/Storage/Audit/ops 均由 Nacos 下发。env / `.env` 仅放密钥与部署引导；TOML / `agent.toml` 仅作 standalone 兜底与 L2 MCP 静态清单。

配置分层与单一真相源详见 [`docs/api-conventions.md` §6](docs/api-conventions.md) 与 [`docs/api-inventory.md`](docs/api-inventory.md)。

---

## 快速启动

前置：Docker（基础设施）、Python 3.11+ 与各层 `.venv`、Node.js 20+、JDK 21 + Maven；L0 需先将 `Qwen3-0.6B` 权重放到 `L0-inference-engine/models/Qwen3-0.6B`（模型目录被 `.gitignore` 忽略）。

### 方式一：本地开发栈（推荐，dev-local）

基础中间件跑 Docker，应用层全部本地进程，便于断点调试：

```bash
./scripts/dev-up.sh          # 基础设施 + 迁移 + Nacos(aicoding-local) + L0–L5/ops/Java 5
cd admin && npm install && ./scripts/dev.sh   # 统一控制台 :8080（默认开启登录守卫）
```

- Nacos group：`aicoding-local`
- 网关：`http://127.0.0.1:18088`；控制台：`http://127.0.0.1:8080`（初始管理员 `admin` / `admin123456`）
- 停止：`./scripts/down.sh`
- VS Code 调试配置已对齐：`launch.json` 覆盖 L0–L5 + api-gateway + Web，凭据由根 `.env` 提供

### 方式二：全容器 compose 栈

```bash
./scripts/compose-up.sh      # 基础设施 + 应用容器 + Nacos 注册 + smoke-infra 验收
./scripts/compose-down.sh
```

- Nacos group：`aicoding`，所有容器经服务名互通

### 方式三：独立 / 轻量栈

```bash
./start-all.sh               # L0–L5 + ops + Web（不接平台横切，Trace JSONL 兜底）
./scripts/smoke.sh           # 全链路 7 步冒烟
```

### 端口速查

| 服务 | 端口 | 服务 | 端口 |
|---|---:|---|---:|
| admin 控制台 | 8080 | api-gateway | 18088 |
| L0 推理引擎 | 8000 | L1 模型网关 | 8100 |
| L2 Agent 运行时 | 8200 | L3 工作流编排 | 8300 |
| L4 应用与知识 | 8400 | L5 评测飞轮 | 8500 |
| ops 代理 | 8090 | auth-service | 8180 |
| trace-service | 8600 | storage-service | 8650 |
| audit-service | 8660 | PostgreSQL | 55432 |
| Redis / RabbitMQ | 6379 / 5672 | Nacos / 控制台 | 8848 / 8858 |

---

## 验证与质量门禁

```bash
# 1) 基础设施功能级验收（PG/Redis/Nacos/MQ/S3/Loki/Prometheus/Grafana 真联通）
./scripts/smoke-infra.sh local

# 2) 全链路 7 步冒烟：L0→L1→L2→L3(审批)→L4(9 步)→L5 评测→同 trace_id 串联
curl -X POST http://127.0.0.1:18088/api/ops/smoke -H "Authorization: Bearer <token>"

# 3) 全栈测试：L0–L5 pytest + Java Maven + admin 单测/契约/E2E/架构 + OpenAPI 契约门禁
./scripts/test-all.sh

# 4) 前端独立门禁
cd admin && npm run check:all     # vue-tsc + test + check:arch + audit:ux:check + e2e
```

| 门禁 | 覆盖 |
|---|---|
| `check:arch` | TypeScript AST 校验 MCA-Vue3 四层单向依赖，0 违规 |
| `audit:ux:check` | 设计 token、状态完备性、A11y、bundle 预算，P0/P1 零阻断 |
| `scripts/check-api-contracts.py` | 前端端点声明 ↔ 网关 OpenAPI ↔ Nacos 配置契约一致性 |
| `tests/contract/api-contract.test.ts` | 前端平台端点与 `docs/openapi/gateway.json` 契约比对 |
| `reports/frontend-call-matrix.md` | 72 处前端端点真实全调用矩阵 |
| `reports/frontend-ux-audit.json` | 七维体验评分与自动快照 |

---

## 仓库结构

```text
aicoding/
├── L0-inference-engine/       # 自研 LLM 推理引擎（独立 git）
├── L1-model-gateway/          # 模型网关（独立 git）
├── L2-agent-runtime/          # Agent 运行时（独立 git）
├── L3-workflow-orchestration/ # Durable 工作流（独立 git）
├── L4-application-knowledge/  # 应用与知识层（独立 git）
├── L5-eval-flywheel/          # 评测飞轮（独立 git）
├── platform-services/         # Java 平台 5 服务 + common + migrations
├── admin/                     # Vue 3 统一全栈控制台
├── deploy/nacos/              # Nacos 配置真相源与导入脚本
├── ops/                       # 运维代理与 TCP 转发
├── docs/                      # Diátaxis 知识库（口径 / ADR / 架构图 / 计划 / 归档）
├── scripts/                   # 启动、迁移、Nacos、测试、冒烟、备份全套脚本（索引见 scripts/README.md）
├── reports/                   # 运行态审计产物：全调用矩阵、问题报告、体验快照、全栈联调结论
├── .planning/                 # 历史任务计划与过程记录（非口径源）
├── docker-compose.infra.yml   # 基础设施容器
└── docker-compose.app.yml     # 应用容器
```

---

## 文档导航

完整导航见 [`docs/README.md`](docs/README.md)（同一事实只在一处写全）：

| 主题 | 真相源 |
|---|---|
| 外部统一契约、鉴权边界、网关归一化、Nacos 配置原则 | [`docs/api-conventions.md`](docs/api-conventions.md) |
| 网关外部路径清单、协议豁免、Nacos dataId 清单 | [`docs/api-inventory.md`](docs/api-inventory.md) |
| 唯一错误码表（37 项） | [`docs/api-error-codes.md`](docs/api-error-codes.md) |
| 层间原生契约、Trace/日志/存储事件格式、独立运行 | [`docs/integration.md`](docs/integration.md) |
| 各层能力核心与整层/组件替换入口 | [`docs/layer-replacement-guide.md`](docs/layer-replacement-guide.md) |
| 测试策略与全栈入口 | [`docs/testing.md`](docs/testing.md) |
| 前端架构分层、能力清单与体验治理 | [`docs/adr/`](docs/adr/)、[`admin/README.md`](admin/README.md)、[`docs/frontend/`](docs/frontend/) |
| 前后端架构图（Mermaid） | [`docs/explanation/前后端架构图.md`](docs/explanation/前后端架构图.md) |
| PostgreSQL 全景关系模型（12 schema / 56 表） | [`docs/database-redesign-relational-schema.md`](docs/database-redesign-relational-schema.md) |
| 脚本用途索引 | [`scripts/README.md`](scripts/README.md) |
| 历史归档清单 | [`docs/archive/README.md`](docs/archive/README.md) |

---

## 非目标与远期路线

**明确不做**：
- 模型训练与微调（L6 只做 RL 环境与数据）
- 多卡 Tensor Parallel / 分布式推理（L0 先单卡）
- 兼容所有模型架构（先 Qwen3 系列）
- 生产级 HA / 多租户计费（各层按 MVP 收口）

**远期（L6–L8）**：RL 后训练环境与 reward verifier → A2A / Agent Registry / MCP+A2A 网关 → 数字员工、成本归属与合规治理。

历史阶段文档已统一归档到 [`docs/archive/`](docs/archive/)（清单见 [`docs/archive/README.md`](docs/archive/README.md)），仅作演进追溯，不作为现行口径。
