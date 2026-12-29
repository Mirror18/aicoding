# 层间接口与串联契约

> 目标：L0–L5 六个独立可运行、可整体替换的层，按 `L0 → L1 → L2 → L3 → L4` 真实串联，
> L5 环绕 L2/L3 做评测。本文件定义**层与层之间的原生契约**（API、Trace 事件格式、冒烟验收）；
> 外部统一入口、平台鉴权/规范化与 Nacos 配置见 [`docs/api-conventions.md`](api-conventions.md) 与 [`docs/api-inventory.md`](api-inventory.md)。
> 各层功能核心与成熟项目替换方案见 [`layer-replacement-guide.md`](layer-replacement-guide.md)。

> **配置口径（分层单一来源）**：业务运行配置统一由 Nacos 下发（compose 用 group `aicoding`，dev-local 用 `aicoding-local`；同一份 `deploy/nacos/configs.yml` 经 `import.sh --local` 替换端点），包含共享 DB/Redis/RabbitMQ URL 与 ops 地址；
> env/.env 只承载密钥与部署引导参数；层 TOML 仅 standalone 兜底，L2 MCP Server 静态清单唯一来源为 `L2-agent-runtime/agent.toml`。完整边界见 [`api-conventions.md`](api-conventions.md) §6 与 [`api-inventory.md`](api-inventory.md) §2。

## 1. 串联拓扑（层间原生契约）

```
api-gateway（唯一外部入口；见 docs/api-conventions.md）
  └─▶ L4 应用与知识层
        └─▶ L3 工作流编排
              ├─▶ L2 Agent 运行时
              │     ├─▶ MCP 工具（stdio 沙箱 / HTTP）
              │     └─▶ L1 模型网关（OpenAI 兼容 + sk-aic-* 层内鉴权）
              │           ├─▶ L0 推理引擎   # 自研
              │           ├─▶ Ollama        # 基线对照
              │           └─▶ 云端 OpenAI 兼容 API
              └─▶ L1 模型网关（工作流里的纯 LLM 步骤）

L5 评测飞轮：调用 L2 / L3 跑评测用例 → 读取 Trace → 生成报告 + 门禁退出码
```

## 2. 统一约定

- **模型协议**：所有模型调用一律走 OpenAI 兼容协议（`/v1/chat/completions`、`/v1/models`）。
  L2–L5 只认 L1 网关，不直连 L0 或云端；L0/Ollama/云端只作为 L1 的后端。
- **L1 层内鉴权**：L1 数据面 `sk-aic-*` Key 的签发/校验/限流/配额/用量/成本属于 L1 本身，替换 L1 不可绕过；平台鉴权只由网关与 auth-service 承担。
- **健康检查**：每个 HTTP 服务都提供 `GET /healthz`，返回 `200 {"status":"ok"}`。
- **追踪**：独立运行按 JSONL 追加到 `$AICODING_TRACE_DIR`；微服务模式由 Nacos 下发 `db`，直写 PG `traces.spans`（见 §6.1）。

### 端口约定（仅独立运行模式默认；微服务模式由 Nacos 服务发现决定）

| 层 | 默认端口 | 协议/入口 |
|---|---|---|
| L0 推理引擎 | 8000 | OpenAI 兼容 `/v1/*` |
| L1 模型网关 | 8100 | OpenAI 兼容 `/v1/*` + 管理 `/admin/*` |
| L2 Agent 运行时 | 8200 | REST `/v1/runs*` + CLI |
| L3 工作流编排 | 8300 | REST `/v1/workflows*`、`/v1/runs*` + CLI |
| L4 应用与知识层 | 8400（API） | REST（前端统一收敛到根目录 `admin/`，经网关访问） |
| L5 评测飞轮 | CLI / 8500 | `eval serve` 轻量 HTTP 报表服务（报告列表 / 基线 Diff / 基线固化） |
| ops 运维代理 | 8090 | 根目录 `ops/proxy.py`：`/ops/status`、`/ops/logs/{layer}`、`POST /ops/smoke`（流式） |
| 管理后台 | 8080 | 根目录 `admin/` Host Portal（Vue3 + Vite），各层独立模式见 `admin/scripts/dev-standalone.sh` |

### 环境变量约定（独立运行模式默认值；微服务模式由 Nacos 下发）

| 变量 | 独立运行默认值 | 使用者 |
|---|---|---|
| `AICODING_TRACE_DIR` | `./traces` | L1 / L2 / L3 / L4 / L5（微服务模式改由 Nacos 下发 `db`） |
| `AICODING_GATEWAY_URL` | 本地 L1 数据面地址 | L2 / L3 / L4 / L5 |
| `AICODING_GATEWAY_KEY` | 无（必填） | L2 / L3 / L4 / L5 |
| `AICODING_AGENT_URL` | 本地 L2 地址 | L3 / L4 / L5 |
| `AICODING_WORKFLOW_URL` | 本地 L3 地址 | L4 / L5 |
| `AICODING_DEFAULT_MODEL` | `qwen3-0.6b` | L3 / L4 |
| `AICODING_L4_CALLBACK_URL` | 本地 L4 地址 | L4（L3 编排回调 L4 的地址） |
| `AICODING_L5_URL` | 本地 L5 地址 | 管理后台（L5 报表服务） |
| `AICODING_OPS_URL` | 本地 ops 地址 | 管理后台（根目录运维代理） |
| `AICODING_DATABASE_URL` | 本地 PG 连接串 | L1–L4 通用数据库兜底（层专属变量优先） |
| `AICODING_L0_URL` | 本地 L0 数据面地址 | L1 本地后端预设地址（`scripts/up.sh` 启用 `l0-local` 渠道时使用） |
| `AICODING_ORCHESTRATOR_MODE` | `l3` | L4 任务编排模式：`l3` 委托 L3 工作流，`local` 为 L4 进程内轻量编排（脱离 L3 独立运行） |
| `AICODING_L4_WORKFLOW_DIRECT` / `AICODING_L4_WORKFLOW_APPROVAL` | `wf_l4_task` / `wf_l4_task_approval` | L4 注册到 L3 的工作流 ID（多实例隔离） |
| `AICODING_SANDBOX_TOOL` | `test_runner.run_tests` | L4 委托 L2 执行的 MCP 测试工具名（`server.tool`） |
| `AICODING_OPS_SERVICES` | 默认 L0–L5 清单 | ops 代理 `/ops/status` 探活服务清单（JSON 数组 `[{key,name,url}]`） |

### Trace 事件格式（JSONL，一行一条）

```json
{
  "ts": "2026-12-25T12:00:00Z",
  "trace_id": "tr_xxx",
  "span_id": "sp_xxx",
  "parent_id": "sp_yyy",
  "layer": "L2",
  "kind": "tool",
  "name": "get_realtime_quote",
  "model": null,
  "input_tokens": 0,
  "output_tokens": 0,
  "cost_usd": 0.0,
  "latency_ms": 120,
  "status": "ok",
  "error": null,
  "attrs": {}
}
```

- `kind` 取值：`llm`、`tool`、`agent_run`、`workflow_step`、`workflow_run`、`approval`、`eval`、`app_task`（L4 任务生命周期事件）
- 同一条链路的事件共享 `trace_id`，通过 `span_id` / `parent_id` 组成调用树
- `trace_id` 对下游是不透明标识：上层传入的合法 `tr_*` 原样透传（如 L4 的 `tr_<ts>_<hex>`、L5 的 `tr_eval_<16hex>`），
  缺失或非法时由入口层生成 `tr_<16hex>`；每层转发给下层时必须同时在请求头 `X-Trace-Id` 与请求体中传递
  （L1 转发后端时同样携带 `X-Trace-Id`）
- **父 span 传播**：每层为当前操作生成 `span_id`，向下游发请求时在请求头带 `X-Parent-Span-Id: <本层 span_id>`；
  下游把收到该头作为自身事件的 `parent_id`（L2/ L3 入口同时支持请求体 `parent_span_id` 回退）。
  这样 L4 → L3 → L2 → L1 → L0 的事件在同一 `trace_id` 下能按 `parent_id` 连成调用树。

## 3. 各层对外契约（最小）

### L0 推理引擎（:8000）

- `GET /v1/models` → `{"data":[{"id":"qwen3-0.6b"}]}`
- `POST /v1/chat/completions`：支持 `model`、`messages`、`temperature`、`top_p`、`max_tokens`、`stream`
- **原生工具调用（P7，为 L2 补齐）**：请求支持 OpenAI `tools` / `tool_choice`；消息支持 assistant `tool_calls`
  （`{id, type:"function", function:{name, arguments}}`）与 `role:"tool"`（`tool_call_id` / `name`）；
  响应返回 `tool_calls`（流式 `delta.tool_calls` 带 `index`/`id`/`type`/`function`），有工具调用时
  `finish_reason="tool_calls"`。`tool_choice`：`"none"` 不渲染工具；`{"type":"function","function":{"name":...}}`
  只注入该工具；`"auto"` / `"required"` 注入全部工具（`required` 仅透传、不做解码期强制）。
  L0 只返回 `tool_calls`，不执行工具；由 L2 执行 MCP 工具并回填 `role:"tool"` 结果。
- 启动（独立运行示例）：`python cli.py serve --host <host> --port <port> --model <path>`
- 被 L1 以「OpenAI 兼容后端」接入：`base_url=<L0 原生数据面地址>`（微服务模式由 Nacos `l1.yaml` 下发，独立运行见本地默认配置）

### L1 模型网关（:8100）

- `GET /v1/models`：聚合各后端可用模型
- `POST /v1/chat/completions`：鉴权 → 限流/配额 → 按模型路由 → 统计 → 失败回退；
  请求体原样透传 `tools` / `tool_choice` / assistant `tool_calls` / `role:"tool"` 消息，SSE 逐事件透传
  （含 `delta.tool_calls`）
- 管理 API：`POST/GET/PATCH/DELETE /admin/keys*`、`GET /admin/usage`、`GET /admin/costs`、
  `GET/POST/PUT/PATCH/DELETE /admin/backends*`、`POST /admin/backends/{name}/test`、`GET /admin/backend-presets`、
  `GET/PATCH /admin/routing`、`GET /admin/traces`、`GET /admin/traces/{trace_id}/tree`
- 后端配置：`[{name, type("openai|openai_compat|anthropic|gemini|deepseek|l0"), base_url, api_key?, api_key_env?, models[], model_map{}, priority, weight, timeout_s, price_*, enabled}]`
- 被 L2 / L3 / L4 / L5 以 OpenAI SDK 接入（`base_url=<L1 原生数据面地址>` + `sk-aic-*` Bearer Key，地址由 Nacos 下发）

### L2 Agent 运行时（:8200）

- `POST /v1/runs`：请求 `{task, model?, tools_allow?, tools_deny?, max_turns?, trace_id?}`，
  返回 `{run_id, status, final_answer, tool_calls[], usage, trace_id}`
- `GET /v1/runs/{run_id}`：返回运行详情（轮次、工具调用、token、耗时）
- `GET /v1/runs`：运行列表
- `POST /v1/runs` 支持可选 `async_mode=true`（后台执行并立即返回 `run_id`）
- `POST /v1/runs/{run_id}/cancel`：强制中止并置 `status="cancelled"`
- `GET /admin/mcp/tools`、`POST /admin/mcp/tools/{server}/{tool}/probe`：MCP 工具定义与健康/单工具探活
- CLI：`agent run "<task>" [--allow ...] [--deny ...] [--model ...]`
- 配置：模型走 `AICODING_GATEWAY_URL/KEY`；MCP Server 列表（stdio / HTTP）；沙箱资源限制
- 被 L3 作为 `agent` 步骤调用；被 L5 作为被评测目标

### L3 工作流编排（:8300）

- `POST /v1/workflows`：注册/更新工作流定义（YAML/JSON，步骤类型 `llm` / `tool` / `agent` / `approval` / `condition` / `parallel`）
- `POST /v1/workflows/{id}/runs`：触发运行 → `{run_id}`
- `GET /v1/runs/{run_id}`：状态、每步输入输出、当前等待的审批
- `POST /v1/runs/{run_id}/approvals/{step_id}`：`{"decision":"approve"|"reject","comment":""}`
- `POST /v1/schedules`：cron 触发
- `GET /v1/runs/{run_id}/export`：导出运行记录
- `GET /v1/runs/{run_id}/timeline`：步骤生命周期 / 审批等待时间序列
- `POST /v1/runs/{run_id}/resume` / `cancel`：断点续跑 / 取消
- CLI：`wf run <workflow.yaml>`
- 步骤可调用 L2（`AICODING_AGENT_URL`）与 L1（`AICODING_GATEWAY_URL`）
- 被 L4 触发长任务；被 L5 作为评测目标之一

### L4 应用与知识层（:8400 API；前端统一在根目录 `admin/`）

- REST API：`/v1/spaces*`（含 `POST /v1/spaces/{space_id}/reindex` 重新切块索引）、`/v1/apps/rag/*`、`/v1/tasks*`、
  `GET /v1/system/info`、`GET /v1/system/downstream`（统一 `services` 探活结构，保留 `l1/l2/l3` 兼容键）
- 前端统一由根目录 `admin/`（:8080）提供：业务前台工作台（RAG 问答 / Deep Research / Coding Agent / 模型游乐场）与 L0–L5 管控后台
- 通过 `AICODING_GATEWAY_URL` / `AICODING_AGENT_URL` / `AICODING_WORKFLOW_URL` 调用下层
- 任务编排（状态机/持久化/人工审批）统一委托 L3 工作流：L4 注册 `wf_l4_task` / `wf_l4_task_approval`，
  L3 通过内部回调 `/internal/orchestration/tasks/{execute,finalize}` 驱动 L4 执行 Profile 与落定审批；
  代码测试沙箱统一委托 L2（`test_runner` MCP 工具，由 L3 编排中的 Coding 流程调用）
- Docker Compose 一键启动，部署到腾讯云公网可访问

### L5 评测飞轮（CLI + :8500 报表服务）

- CLI：`eval run --suite <suite.yaml> --target <L2/L3 原生地址> --baseline <baseline.json> --report <dir>`
- 报表服务：`eval serve --host --port 8500`（`/healthz`、`/reports`、`/reports/latest`、`/reports/{name}`、`/baseline`、`/baseline/diff`、`POST /baseline/promote`）
- 读取 `AICODING_TRACE_DIR` 或 Trace DB 做失败归因
- 退出码：0 = 通过，非 0 = 低于基线阈值（CI 门禁）

## 4. 端到端串联验收（冒烟）

已固化为 `scripts/up.sh`（一键拉起 L0–L5 + ops，共享 `AICODING_TRACE_DIR`）+ `scripts/smoke.sh`（逐条验证下述 7 项）
+ `scripts/down.sh`（停止服务）。用法：

```bash
./scripts/up.sh && ./scripts/smoke.sh
export AICODING_GATEWAY_KEY=sk-aic-...   # 也可由 up.sh 自动签发
./scripts/down.sh
```

逐条验证：

1. 起 L0 → `curl :8000/v1/chat/completions` 返回正常
2. 起 L1（后端含 L0）→ 用签发的 Key 调 `:8100/v1/chat/completions` 成功，用量与成本可查
3. 起 L2（模型指向 L1）→ `POST /v1/runs` 完成任务，Trace 落盘
4. 起 L3 → 触发含 `agent` 步骤 + `approval` 步骤的工作流，审批后完成
5. 起 L4 → 通过页面/接口触发任务，端到端返回带引用的结果
6. 跑 L5 → `eval run` 对 L2 跑 ≥30 条用例，生成报告；低于阈值退出码非 0
7. 全链路 Trace 在同一 `AICODING_TRACE_DIR` 下能按 `trace_id` 串成一棵树

## 5. 独立运行与降级

串联是最终验收，不阻塞各层独立开发；每层都能脱离上层单独跑通自身验收：

| 层 | 独立运行方式（未接下层时） |
|---|---|
| L0 | 无依赖，自带 OpenAI API |
| L1 | 可只接 Ollama / 云端 OpenAI 兼容 API（出厂预设全部 `enabled=false`，不依赖 L0 就绪；`scripts/up.sh` 显式启用 `l0-local`） |
| L2 | 可直连任意 OpenAI 兼容 endpoint（不依赖 L1 就绪） |
| L3 | 可用 mock 步骤（不依赖 L2 就绪） |
| L4 | `AICODING_ORCHESTRATOR_MODE=local` + `AICODING_LLM_MODE=mock` 可完全脱离 L1/L2/L3 独立运行；编排层为通用端口 `TaskOrchestrator`，`l3`/`local`/自定义适配层可自由替换 |
| L5 | 可评测任意 OpenAI 兼容 endpoint / L2（`MockTarget` 可完全离线） |

---

## 6. 微服务平台与 Trace/日志契约

> **现行口径以 [`docs/api-conventions.md`](api-conventions.md) §0/§4/§6 与 [`docs/api-inventory.md`](api-inventory.md) 为准**：
> 外部请求一律经 `api-gateway`；鉴权与入参/出参规范化归网关，各层保持可替换的原生契约；
> 所有内部服务地址与配置由 Nacos 统一下发，禁止硬链接与硬配置。本节仅保留层间原生契约与 Trace/日志/存储的事件格式。

### 6.1 Trace 双模式（取消 JSONL 双写）

- `AICODING_TRACE_BACKEND=file|db`：**默认 `file`**（JSONL 仅独立运行/单测兜底）；微服务模式由 Nacos `common.yaml` 下发 `db`，各层统一走 `platform_bridge.trace_client`（Nacos/env 优先级）直写 PG `traces.spans` + `traces.span_attributes`；db 失败显式告警并回退 JSONL。
- `AICODING_TRACE_DB_URL` 由 Nacos `common.yaml` 下发（独立运行可用本地默认值）。
- Span 字段：`trace_id/span_id/parent_id/layer/service/kind/name/status/ts/duration_ms`；附加属性落 `traces.span_attributes(trace_id, span_id, attr_key, attr_value)` 键值子表（运行库已无 `jsonb` 列），其余契约字段按 key 展开。
- 写入失败打印结构化 `event=degrade component=trace_db reason=insert_failed fallback=none trace_id=...`，不中断业务。
- `trace-service` 提供 `/api/traces`、`/api/traces/events`（扁平事件，db 模式供 L1 管理端统一查询）、`/api/traces/{id}`、`/api/traces/{id}/tree`、`/api/traces/{id}/export`、POST `/api/traces/retention?days=30`、内部 `POST /api/traces/spans`（平台服务 span 上报）。
- L1 `trace_query.py`、L5 归因、admin 瀑布流在 db 模式下应查询 trace-service（JSONL 仅作导出/降级）。

### 6.2 日志 trace_id 注入

- 各层 FastAPI 入口挂 `platform_bridge.log_config.install_fastapi_trace_middleware`：读/生成 `X-Trace-Id` → contextvar → 透传下游 + 响应回写；
  `logging.Filter` 注入 `trace_id/span_id/service/layer`，统一 JSON 日志格式；uvicorn.access 也经 ASGI bridge 写入 `trace_id`。
- 平台 Java 服务用 `TraceIdFilter`（MDC）+ JSON logback 输出同名字段。
- 日志字段：`ts/level/service/layer/trace_id/span_id/logger/msg`；结构化降级日志含 `event/component/reason/fallback`。
- Promtail 按形态采集 → Loki：compose 用 `promtail-compose.yml`（docker_sd 采 stdout），dev-local 用 `promtail-local.yml`（采 `.run/logs/*.log`）；positions 落在持久卷 `/var/lib/promtail`；JSON 解析 `service/layer/level` label；日志不进 PG（Loki 7 天 retention）。

### 6.3 对象存储契约

- `storage-service` 上传 `/api/storage/objects?tenant=...`（multipart），下载 `/api/storage/objects/{key}`，
  列表 `/api/storage/objects`，预签名 `/api/storage/presign?key=&method=GET|PUT&expiresSeconds=`。
- 文件本体在 SeaweedFS，PG `storage.objects` 只保存 bucket/object_key/tenant_id/content_type/size_bytes/s3_url 元数据。
- `AICODING_STORAGE_BACKEND=local|service` 默认 `local`（离线兜底）。

### 6.4 启动与验收

- 平台服务：`docker compose -f docker-compose.infra.yml -f docker-compose.app.yml up -d`
- 平台冒烟：`./scripts/smoke-platform.sh`（登录→网关→Nacos 注册→Trace Tree→Storage 上传下载预签名→Audit）
- 基础设施功能级验收：`./scripts/smoke-infra.sh compose|local`（PG/Redis/Nacos/RabbitMQ/SeaweedFS/Loki/Prometheus/Grafana 真联通断言；compose-up 自动执行）
- 全链路冒烟（Trace 直写 PG）：`AICODING_TRACE_BACKEND=db ./scripts/up.sh && AICODING_TRACE_BACKEND=db ./scripts/smoke.sh`

### 6.5 容器化与产物/审计接入

- **首次运行初始化数据**：Flyway 首次迁移写入默认租户/权限/钱包/Prompt/评测套件；`auth-service` 首次启动在 `auth.users` 为空时创建初始管理员（Nacos `auth.yaml` `initial-admin.*`）；`l1-gateway` 首次启动在 `l1.api_keys` 为空时写入初始 Key（Nacos `l1.yaml` `initial-key`）；`up.sh` 在 `l1.backends` 为空时写入 L0 初始后端。均为空表触发、幂等、不覆盖后续管理面修改。
- **容器**：`deploy/dockerfiles/{l1-gateway,l2-agent,l3-workflow,l4-app,l5-eval}.Dockerfile`（仓库根 build context，共用 `platform_bridge/`，镜像不烘焙业务配置，微服务配置启动时从 Nacos 拉取；L1 `gateway.toml` 与 L2 `agent.toml` 仅作 standalone 兜底/静态 MCP 清单挂载）；由 `docker-compose.app.yml` 一键编排（含 ops/admin），L0 不部署。Python 实例由 `scripts/nacos-register.sh` 注册到 Nacos（compose-up 等健康后执行；compose-down 注销）。
- **运行形态与中间件验收**：dev-local（中间件 Docker + 应用本地进程，`scripts/dev-up.sh`）/ compose（全容器，`scripts/compose-up.sh`）/ standalone（`scripts/up.sh`）；中间件收口与功能级验收见 [`archive/2026-12-29-中间件与基础设施收口设计.md`](archive/2026-12-29-中间件与基础设施收口设计.md)。
- **网关路由**：`/api/l1/**`…`/api/l5/**` 用 `RewritePath` 去掉 `/api/lN` 前缀后按服务名（静态容器 DNS）转发；平台 Java 服务走 `lb://` + Nacos Discovery。
- **对象存储**：`platform_bridge/storage_client.py`（`AICODING_STORAGE_BACKEND=service`）；L4 研究报告 `default/{task_id}/research/report.md`、Coding 补丁 `default/{task_id}/coding/patches.json`、L3 导出 `default/{run_id}/workflow/export.json`、L5 报告 `default/eval/{report_dir}/report.json|report.md|failed_cases.json`；失败 `event=degrade` 告警并保留本地结果。
- **审计**：`platform_bridge/audit_client.py`（`AICODING_AUDIT_ENABLED=true`），异步 best-effort 写 `audit.logs`；已埋点 L1 Key 创建/吊销、L3 审批提交、L4 Coding 任务创建/审批。
