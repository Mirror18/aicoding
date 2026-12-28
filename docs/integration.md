# 层间接口与串联契约

> 目标：L0–L5 六个最小 MVP 不仅能各自独立跑起来，还能在外部按 `L0 → L1 → L2 → L3 → L4` 真实串起来，
> L5 环绕 L2/L3 做评测。本文件是层间对接的唯一约定（端口、API、环境变量、Trace 格式、冒烟验收）。
> 各层功能核心与成熟项目替换方案见 [`layer-replacement-guide.md`](layer-replacement-guide.md)。

## 1. 串联拓扑

```
用户 / 浏览器
  └─▶ L4 应用与知识层 (API :8400 + Web :8080)
        └─▶ L3 工作流编排 (:8300)
              ├─▶ L2 Agent 运行时 (:8200)
              │     ├─▶ MCP 工具（stdio 沙箱 / HTTP）
              │     └─▶ L1 模型网关 (:8100)
              │           ├─▶ L0 推理引擎 (:8000)   # 自研
              │           ├─▶ Ollama (:11434)        # 基线对照
              │           └─▶ 云端 OpenAI 兼容 API
              └─▶ L1 模型网关（工作流里的纯 LLM 步骤）

L5 评测飞轮：调用 L2 / L3 跑评测用例 → 读取统一 Trace 目录 → 生成报告 + 门禁退出码
```

## 2. 统一约定

- **模型协议**：所有模型调用一律走 OpenAI 兼容协议（`/v1/chat/completions`、`/v1/models`）。
  L2–L5 只认 L1 网关（通过环境变量配置），不直连 L0 或云端；L0/Ollama/云端只作为 L1 的后端。
- **鉴权**：仅 L1 网关数据面做 `Authorization: Bearer <API_KEY>` 鉴权（L1 签发与校验 Key，上层通过环境变量注入）；其他层当前不做鉴权。
- **健康检查**：每个 HTTP 服务都提供 `GET /healthz`，返回 `200 {"status":"ok"}`。
- **追踪**：每层把事件以 JSONL 追加到 `$AICODING_TRACE_DIR`（默认仓库根 `./traces/`）；
  各层 `.env` 的 `../traces` 按层目录解析，从任意工作目录单独启动均落到同一 Trace 目录；
  `kind` 白名单统一为 `llm`/`tool`/`agent_run`/`workflow_step`/`workflow_run`/`approval`/`eval`/`app_task`，
  时间戳统一为秒级 UTC `YYYY-MM-DDTHH:MM:SSZ`。
  请求头 `X-Trace-Id` 贯穿整条调用链，缺失时由入口层生成并向下传递。
- **配置**：全部通过环境变量注入，默认值指向本机端口，便于一键串联。

### 端口约定

| 层 | 默认端口 | 协议/入口 |
|---|---|---|
| L0 推理引擎 | 8000 | OpenAI 兼容 `/v1/*` |
| L1 模型网关 | 8100 | OpenAI 兼容 `/v1/*` + 管理 `/admin/*` |
| L2 Agent 运行时 | 8200 | REST `/v1/runs*` + CLI |
| L3 工作流编排 | 8300 | REST `/v1/workflows*`、`/v1/runs*` + CLI |
| L4 应用与知识层 | 8400（API）/ 8080（Web） | Web UI + REST |
| L5 评测飞轮 | CLI / 8500 | `eval serve` 轻量 HTTP 报表服务（报告列表 / 基线 Diff / 基线固化） |
| ops 运维代理 | 8090 | 根目录 `ops/proxy.py`：`/ops/status`、`/ops/logs/{layer}`、`POST /ops/smoke`（流式） |
| 管理后台 | 8080 | 根目录 `admin/` Host Portal（Vue3 + Vite），各层独立模式见 `admin/scripts/dev-standalone.sh` |

### 环境变量约定

| 变量 | 默认值 | 使用者 |
|---|---|---|
| `AICODING_TRACE_DIR` | `./traces` | L1 / L2 / L3 / L4 / L5 |
| `AICODING_GATEWAY_URL` | `http://127.0.0.1:8100/v1` | L2 / L3 / L4 / L5 |
| `AICODING_GATEWAY_KEY` | 无（必填） | L2 / L3 / L4 / L5 |
| `AICODING_AGENT_URL` | `http://127.0.0.1:8200` | L3 / L4 / L5 |
| `AICODING_WORKFLOW_URL` | `http://127.0.0.1:8300` | L4 / L5 |
| `AICODING_DEFAULT_MODEL` | `qwen3-0.6b` | L3 / L4 |
| `AICODING_L4_CALLBACK_URL` | `http://127.0.0.1:8400` | L4（L3 编排回调 L4 的地址） |
| `AICODING_L5_URL` | `http://127.0.0.1:8500` | 管理后台（L5 报表服务） |
| `AICODING_OPS_URL` | `http://127.0.0.1:8090` | 管理后台（根目录运维代理） |
| `AICODING_DATABASE_URL` | `postgresql://aicoding:aicoding@127.0.0.1:55432/aicoding` | L1–L4 通用数据库兜底（层专属变量优先） |
| `AICODING_L0_URL` | `http://127.0.0.1:8000/v1` | L1 本地后端预设地址（`scripts/up.sh` 启用 `l0-local` 渠道时使用） |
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
- 启动：`python cli.py serve --host 127.0.0.1 --port 8000 --model <path>`
- 被 L1 以「OpenAI 兼容后端」接入：`base_url=http://127.0.0.1:8000/v1`

### L1 模型网关（:8100）

- `GET /v1/models`：聚合各后端可用模型
- `POST /v1/chat/completions`：鉴权 → 限流/配额 → 按模型路由 → 统计 → 失败回退；
  请求体原样透传 `tools` / `tool_choice` / assistant `tool_calls` / `role:"tool"` 消息，SSE 逐事件透传
  （含 `delta.tool_calls`）
- 管理 API：`POST/GET/PATCH/DELETE /admin/keys*`、`GET /admin/usage`、`GET /admin/costs`、
  `GET/POST/PUT/PATCH/DELETE /admin/backends*`、`POST /admin/backends/{name}/test`、`GET /admin/backend-presets`、
  `GET/PATCH /admin/routing`、`GET /admin/traces`、`GET /admin/traces/{trace_id}/tree`
- 后端配置：`[{name, type("openai|openai_compat|anthropic|gemini|deepseek|l0"), base_url, api_key?, api_key_env?, models[], model_map{}, priority, weight, timeout_s, price_*, enabled}]`
- 被 L2 / L3 / L4 / L5 以 OpenAI SDK 接入（`base_url=http://127.0.0.1:8100/v1` + Bearer Key）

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

### L4 应用与知识层（:8400 API / :8080 Web）

- REST API：`/v1/spaces*`（含 `POST /v1/spaces/{space_id}/reindex` 重新切块索引）、`/v1/apps/rag/*`、`/v1/tasks*`、
  `GET /v1/system/info`、`GET /v1/system/downstream`（统一 `services` 探活结构，保留 `l1/l2/l3` 兼容键）
- 统一全栈控制台 `admin/`（:8080）聚合业务前台工作台（RAG 问答 / Deep Research / Coding Agent / 模型游乐场）与 L0–L5 管控后台
- 通过 `AICODING_GATEWAY_URL` / `AICODING_AGENT_URL` / `AICODING_WORKFLOW_URL` 调用下层
- 任务编排（状态机/持久化/人工审批）统一委托 L3 工作流：L4 注册 `wf_l4_task` / `wf_l4_task_approval`，
  L3 通过内部回调 `/internal/orchestration/tasks/{execute,finalize}` 驱动 L4 执行 Profile 与落定审批；
  代码测试沙箱统一委托 L2（`test_runner` MCP 工具，由 L3 编排中的 Coding 流程调用）
- Docker Compose 一键启动，部署到腾讯云公网可访问

### L5 评测飞轮（CLI，可选 :8500）

- CLI：`eval run --suite <suite.yaml> --target http://127.0.0.1:8200 --baseline <baseline.json> --report <dir>`
- 读取 `AICODING_TRACE_DIR` 做失败归因
- 退出码：0 = 通过，非 0 = 低于基线阈值（CI 门禁）

## 4. 端到端串联验收（冒烟）

已固化为 `scripts/up.sh`（一键拉起 L0–L4，共享 `AICODING_TRACE_DIR`）+ `scripts/smoke.sh`（逐条验证下述 7 项）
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

## 10. 微服务平台与 Trace/日志契约（2026-12-28）

### 10.1 平台服务与端口

| 服务 | 端口 | 说明 |
|---|---|---|
| PostgreSQL(pgvector) | `127.0.0.1:55432` | 唯一业务数据库；含 `l1`–`l4`、`auth`、`audit`、`traces`、`storage`、`platform` schema；另建 `nacos` 库供 Nacos 外部存储 |
| Redis | `127.0.0.1:6379` | 限流（网关 + L1） |
| RabbitMQ | `127.0.0.1:5672 / 15672` | 事件总线（Outbox / `audit.events`） |
| Nacos | `127.0.0.1:8848/9848/9849` | 注册 + 配置中心（外部 PG `nacos` 库；启动读取 + 重启生效） |
| SeaweedFS | `127.0.0.1:8333(S3)/9333/8888` | 对象存储文件本体 |
| Loki + Promtail | `127.0.0.1:3100` | 日志中心（日志不进 PG） |
| Prometheus + Grafana | `127.0.0.1:9090 / 3000` | 指标与面板 |
| api-gateway | `127.0.0.1:18088`（网关默认 8088，本机 8088 被 SSH 隧道占用时映射 18088） | Spring Cloud Gateway，统一入口 |
| auth-service | `127.0.0.1:8180` | OIDC 授权码 + PKCE、用户/角色/登录审计（**不含 API Key**） |
| trace-service | `127.0.0.1:8600` | Trace 查询/Tree/导出/保留期（读 PG `traces.spans`） |
| storage-service | `127.0.0.1:8650` | SeaweedFS S3 封装 + PG `storage.objects` 元数据 |
| audit-service | `127.0.0.1:8660` | 审计日志查询/导出（append-only `audit.logs`） |

**网关路由**：`/auth/**`→auth-service、`/v1/**`→l1-gateway、`/api/l1..l5/**`→各层、`/api/traces/**`→trace-service、
`/api/storage/**`→storage-service、`/api/audit/**`→audit-service。网关验 JWT（边缘），去除外部伪造的
`X-User-Id`/`X-Tenant-Id`/`X-Roles` 后按 JWT 重新注入；业务层不做 JWT 中间件、不做服务间 Tokens。L1 API Key 保留在 L1。

### 10.2 Trace 双模式（取消 JSONL 双写）

- `AICODING_TRACE_BACKEND=file|db`：**默认 `file`**（JSONL 仅离线/单测兜底）；Compose/总控设 `db` 时各层直写 PG `traces.spans`，**不再写 JSONL**。
- `AICODING_TRACE_DB_URL` 默认 `postgresql://aicoding:aicoding@127.0.0.1:55432/aicoding`。
- Span 字段：`trace_id/span_id/parent_id/layer/kind/name/status/ts/duration_ms/attrs(jsonb)`，其余契约字段合入 `attrs`。
- 写入失败打印结构化 `event=degrade component=trace_db reason=insert_failed fallback=none trace_id=...`，不中断业务。
- `trace-service` 提供 `/api/traces`、`/api/traces/{id}`、`/api/traces/{id}/tree`、`/api/traces/{id}/export`、POST `/api/traces/retention?days=30`。
- L1 `trace_query.py`、L5 归因、admin 瀑布流在 db 模式下应查询 trace-service（JSONL 仅作导出/降级）。

### 10.3 日志 trace_id 注入（Phase F）

- 各层 FastAPI 入口挂 `platform_bridge.log_config.install_fastapi_trace_middleware`：读/生成 `X-Trace-Id` → contextvar → 透传下游 + 响应回写；
  `logging.Filter` 注入 `trace_id/span_id/service/layer`，统一 JSON 日志格式；uvicorn.access 也经 ASGI bridge 写入 `trace_id`。
- 平台 Java 服务用 `TraceIdFilter`（MDC）+ JSON logback 输出同名字段。
- 日志字段：`ts/level/service/layer/trace_id/span_id/logger/msg`；结构化降级日志含 `event/component/reason/fallback`。
- Promtail 采集 `.run/logs/*.log` → Loki，可按 `trace_id` 检索并与 `traces.spans` 对齐；日志不进 PG。

### 10.4 对象存储契约

- `storage-service` 上传 `/api/storage/objects?tenant=...`（multipart），下载 `/api/storage/objects/{key}`，
  列表 `/api/storage/objects`，预签名 `/api/storage/presign?key=&method=GET|PUT&expiresSeconds=`。
- 文件本体在 SeaweedFS，PG `storage.objects` 只保存 bucket/object_key/tenant_id/content_type/size_bytes/s3_url 元数据。
- `AICODING_STORAGE_BACKEND=local|service` 默认 `local`（离线兜底）。

### 10.5 启动与验收

- 平台服务：`docker compose -f docker-compose.infra.yml -f docker-compose.app.yml up -d`
- 平台冒烟：`./scripts/smoke-platform.sh`（登录→网关→Nacos 注册→Trace Tree→Storage 上传下载预签名→Audit）
- 全链路冒烟（Trace 直写 PG）：`AICODING_TRACE_BACKEND=db ./scripts/up.sh && AICODING_TRACE_BACKEND=db ./scripts/smoke.sh`

### 10.6 容器化与产物/审计接入（Phase G–I）

- **容器**：`deploy/dockerfiles/{l1-gateway,l2-agent,l3-workflow,l4-app,l5-eval}.Dockerfile`（仓库根 build context，共用 `platform_bridge/`）；由 `docker-compose.app.yml` 一键编排，L0 不部署。Python 实例由 `scripts/nacos-register.sh` 注册到 Nacos（容器重启后重跑）。
- **网关路由**：`/api/l1/**`…`/api/l5/**` 用 `RewritePath` 去掉 `/api/lN` 前缀后按服务名（静态容器 DNS）转发；平台 Java 服务走 `lb://` + Nacos Discovery。
- **对象存储**：`platform_bridge/storage_client.py`（`AICODING_STORAGE_BACKEND=service`）；L4 研究报告 `default/{task_id}/research/report.md`、Coding 补丁 `default/{task_id}/coding/patches.json`、L3 导出 `default/{run_id}/workflow/export.json`、L5 报告 `default/eval/{report_dir}/report.json|report.md|failed_cases.json`；失败 `event=degrade` 告警并保留本地结果。
- **审计**：`platform_bridge/audit_client.py`（`AICODING_AUDIT_ENABLED=true`），异步 best-effort 写 `audit.logs`；已埋点 L1 Key 创建/吊销、L3 审批提交、L4 Coding 任务创建/审批。
