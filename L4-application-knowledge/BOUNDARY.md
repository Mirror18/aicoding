# L4 应用与知识层 · 最小 MVP 边界

> 定位：用 L0–L3 的能力串出一个端到端、可演示的应用体系。
> 采用 **Kernel-Profile 架构**，以统一的知识空间、证据溯源、任务编排为内核，同时支持 **Deep Research Agent**、**Coding Agent** 和 **多知识空间 RAG 助手**。

## 一句话目标

交付一个具备统一内核、包含三大应用形态（Deep Research / Coding Agent / 多知识空间 RAG）的端到端应用系统，复用 L0–L3 能力，提供统一 Web 工作台与 REST API，并部署至腾讯云可公网演示。

## 最小 MVP（必须做）

1. **三大应用形态支持（基于统一 Kernel-Profile）**：
   - **A. Deep Research Agent**：输入主题 → 规划子问题树 → 搜索抓取与网页快照 → 证据交叉整理 → 带可追溯真实来源引用的长报告。
   - **B. Coding Agent**：输入代码仓库/任务要求 → 代码检索与定位 → 计划并生成 Unified Diff → 调用 L2 沙箱运行测试验证（自我修正闭环） → 人工审批与报告。
   - **C. 多知识空间 RAG 助手**：支持多知识空间隔离（平台公共知识 / 租户私有空间） → 语义路由 + 混合检索（Dense + BM25） → 带切片/行级结构化引用问答。
2. **复用下层能力**：
   - 模型调用与计费严格走 L1 网关（OpenAI 兼容协议）；
   - 工具执行与沙箱测试运行走 L2 Agent 运行时；
   - 长生命周期任务可交由 L3 工作流引擎编排并支持状态持久化与人工审批。
3. **统一前端工作台（Vue 3 / Vite）**：
   - 单一应用内 Tab 式切换三大形态；
   - 统一证据抽屉（点击 `[1]`、`[2]` 或代码行号引用即刻滑出真实原文快照）；
   - 实时任务步骤进度与 SSE 流式更新；
   - 代码 Diff 审阅组件与人工审批交互。
4. **结构化引用/证据池**：
   - 结果必须带可追溯来源（Web URL / Git 文件行号 / 文档切片 ID），不可编造；
   - 具备反幻觉校验机制（Verifier），自动识别并剔除虚构引用。
5. **成本与耗时透明**：
   - 每次任务/会话记录 Prompt Token、Completion Token、成本与耗时并在界面实时展示。
6. **部署与演示**：
   - Docker Compose 一键拉起（API :8400 + Web :8080）；
   - 腾讯云公网可访问并附带 3 分钟演示视频与验证用例。

## 架构演进与边界分期

| 维度 | 最小 MVP（本期交付） | 后续迭代扩展 |
|---|---|---|
| 应用形态 | 统一内核支撑三大 Profile（Research / Coding / RAG） | 自由定义 DSL 组装任意第四类应用 |
| 存储底座 | PostgreSQL（共享库 `aicoding` 的 `l4` schema，Flyway 迁移）+ pgvector `vector`（维度随 embedding 模型可配）+ BM25 内存计算 | 分布式 PostgreSQL + pgvector / 独立向量集群 |
| 搜索后端 | DuckDuckGo / SearxNG / 本地网页抓取缓存 | 企业级 Google / Bing Search API 商业授权 |
| 多租户权限 | 单租户/简单 API Key 与空间隔离 | RBAC 细粒度权限控制、SSO、组织架构树 |
| 代码沙箱 | L2 本地安全隔离沙箱 / Docker 临时容器 | K8s 动态微容器集群与极速快照恢复 |

## 验收标准（可测）

| 项 | 标准 |
|---|---|
| 端到端功能 | 公网地址可用，三大应用分别跑通真实用例并返回带真实引用的结果 |
| 下层复用 | 模型调用经 L1（:8100），工具/测试经 L2（:8200），长任务编排经 L3（:8300） |
| 证据与反幻觉 | 随机抽查报告/问答中的 20 条引用，100% 对应真实文档、网页或代码文件行号 |
| 计量透明 | 界面实时展示单次任务的 Token 消耗、耗时与折算成本（USD/RMB） |
| 部署与交付 | Docker Compose 一键启动，提供健全的健康检查 `GET /healthz` |
| 文档规范 | 包含符合 Diátaxis 标准的文档体系，覆盖架构、数据库、API 与部署指南 |

## 前置依赖与层间契约

- 遵循父仓库 `docs/integration.md`：
  - 暴露端口：`8400`（API）与 `8080`（Web）；
  - 健康检查：`GET /healthz` 返回 `{"status":"ok"}`；
  - 环境变量：`AICODING_GATEWAY_URL`、`AICODING_AGENT_URL`、`AICODING_WORKFLOW_URL`、`AICODING_TRACE_DIR`；
  - 追踪机制：全链路透传 `X-Trace-Id`，所有步骤事件追加写入 `$AICODING_TRACE_DIR` 的 JSONL 文件中。
