# 清空数据 + 本地全栈（dev-local）前端驱动全调用审计报告

> 日期：2026-12-29
> 形态：基础服务层 Docker（PG/Redis/RabbitMQ/Nacos/SeaweedFS/Loki+Promtail/Prometheus+Grafana/exporters）+ 其余全部本地进程（Java 5 平台服务、L0–L5、ops、admin vite）
> 数据基线：全部容器/数据卷/本地运行态已清空（含 `.run/backups`、历史 `aicoding-app_*` / `aicoding-infra_*` 卷与网络），首次运行初始化重新生成
> 产物：`reports/frontend-call-matrix.{json,md}`（接口全量调用）、`reports/frontend-issues.{json,md}`（Playwright 全页面遍历）

## 1. 验收结论

| 门禁 | 结果 |
|---|---|
| 清空后首次启动 + 首次运行初始化（Flyway V1–V7、admin、L1 初始 Key/后端、Nacos 预置管理员） | 通过（修复见 B1） |
| `scripts/smoke-platform.sh` | 通过 |
| `scripts/smoke-infra.sh local` | PASS=43 FAIL=0 |
| `scripts/smoke.sh`（L0→L1→L2→L3→L4→L5 跨层 + 同 trace_id 串联） | 通过 |
| 前端全页面遍历 `node admin/tests/e2e/run.mjs --auth --strict` | 34 页，blocker=0 / major=0 / environment=0（26 条存量 minor：大组件告警） |
| 前端接口全量调用 `node admin/tests/e2e/run-calls.mjs` | 91 次调用全部通过，清单端点覆盖 72/72 |
| `scripts/check-api-contracts.py` | 通过（7 份 OpenAPI） |
| `admin npm run test` / `check:arch` / `build` | 20 tests 通过 / 架构校验通过 / 构建通过 |
| L1 / L3 / L4 / L5 pytest | 96 / 221 / 104 / 97 全通过 |
| `mvn -f platform-services/pom.xml test` | 通过 |

## 2. 逐条问题与修复（本轮发现并已修）

| # | 级别 | 层 | 现象 | 根因 | 修复 |
|---|---|---|---|---|---|
| B1 | P0 | infra/bootstrap | 清空数据后 `dev-up.sh` 在导入 Nacos 配置处 403 退出 | 空库时 `nacos.users` 无任何账号（`pg-schema.sql` 有意不预置），`import.sh` 用 `nacos/nacos` 登录失败；Nacos 3 用户缓存刷新存在短暂未命中 | `scripts/db-migrate.sh` 在 `users` 为空时幂等预置 `NACOS_USER/NACOS_PASSWORD`（bcrypt）+ `ROLE_ADMIN`；`deploy/nacos/import.sh` 登录对 403 做 10×2s 重试 |
| B2 | P1 | scripts | `smoke.sh` 第 2 步 L1 `/admin/usage` 401 | `up.sh` 导出 `AICODING_L1_ADMIN_TOKEN`，但 `AICODING_ADMIN_TOKEN` 默认空，smoke 直连 L1 管理面带不上令牌 | `up.sh` 默认 `AICODING_ADMIN_TOKEN=${AICODING_L1_ADMIN_TOKEN:-local-l1-admin-token}` |
| B3 | P0 | L3 schema | L4 任务全部失败：`workflow_nodes_pkey` 唯一冲突 `node_id=execute_profile` | L3 关系表以 `node_id`/`branch_id` 为全局主键，不同工作流同名步骤（L4 `wf_l4_task` 与 `wf_l4_task_approval` 共用 `execute_profile`）注册第二个工作流即冲突 | 新增 `migrations/V4__scope_workflow_graph_keys_by_workflow.sql`：主键改为 `(workflow_id,node_id)`、`(workflow_id,branch_id)`，`workflow_node_io` 增 `workflow_id` 并改复合主键/外键；`store/postgres.py` 写入/读取同步 |
| B4 | P0 | L3 安全/配置 | L4 任务回调 `http://127.0.0.1:8400/internal/...` 被 L3 SSRF 防护拒绝（`SSRF 防护拒绝访问私网/环回`） | SSRF 白名单只读 env `AICODING_SSRF_ALLOWED_HOSTS`，dev-local 无配置；内部可信回调未在配置中心声明 | L3 `Settings` 增加 `ssrf_allowed_hosts`（Nacos `aicoding.engine.ssrf-allowed-hosts` / env 兼容），支持精确 origin 白名单；`configs.yml` l3.yaml 配 `http://l4-app:8400`（`import.sh --local` 自动替换为 `127.0.0.1:8400`） |
| B5 | P0 | L4 | 审批 Coding 补丁列表 500 `NameError: name 'task' is not defined` | `routes_coding.list_patches` 丢弃了 `get_task` 返回值，异常分支又引用 `task.trace_id` | 赋值 `task = await state.task_manager.get_task(task_id)` |
| B6 | P0 | platform_bridge | L5 报告上传 storage 总是降级：`'NoneType' object is not callable` | `storage_client.py` 模块函数 `tenant()` 被同名参数 `tenant` 遮蔽，`tenant or tenant()` 调用到 None | 新增 `default_tenant()` 并在 `_headers`/`store_bytes` 使用 |
| B7 | P1 | L0/Trace | `smoke.sh` 全链路 Trace 检查缺 L0/L1/L2/L3 层（只有单层） | dev-local 下 L0 不接 Nacos 且 `up.sh` 未设置 `AICODING_TRACE_BACKEND=db`，L0 落 JSONL 而其他层写 PG；`smoke.sh` 判断后端时用系统 python3（缺 PyYAML）异常被吞，误判为 file | `up.sh` dev-local 默认导出 `AICODING_TRACE_BACKEND=db`；`smoke.sh` 用带 PyYAML 的 venv python 读 Nacos（env 优先） |
| B8 | P0 | api-gateway | `GET /userinfo` 500（下游收到 `GET /`） | auth 路由对 `/userinfo`、`/.well-known/**` 同样 `stripPrefix(1)` | 拆分为 `auth`（`/auth/**` stripPrefix 1）与 `auth-oidc`（`/oauth2/**`、`/userinfo`、`/.well-known/**` 不 strip） |
| B9 | P1 | L1 配额 | L4 `mount-directory` / `reindex` / `search` 429 → 500 | 初始 Key `rpm_limit` 默认 60（`ApiKeyRecord` 默认值），首次批量入库嵌入调用即超限 | `ensure_initial_key` 初始 Key 改为 `rpm_limit=600`、`daily_token_quota=10_000_000`（与平台 JWT 虚拟 Key 同口径） |
| B10 | P0 | L4 检索 | `POST /api/l4/v1/spaces/search` 500 `list indices must be integers or slices, not tuple` | rerank 分支把已取出的 `(chunk, artifact)` 又当索引下标：`rows[i[3]][0]` | 改为 `item[3][0].content`（`app_server/core/spaces/engine.py`） |

### 非缺陷 / 已按契约确认
- `POST /api/l3/v1/runs/{id}/cancel` 对已完成 run 返回 400 `invalid_transition`、`POST /api/l4/v1/apps/coding/{id}/review` 对非待审批任务返回 409、终态 L4 task cancel 返回 400 `invalid_transition`：均为状态机正确的契约行为，前端仅在可操作状态下展示入口。
- 响应 gzip：网关对 >1KB 的 JSON 响应启用 gzip（浏览器透明解压）；Node 侧调用审计脚本需带 `Accept-Encoding: identity`（脚本已处理），非产品缺陷。
- `reports/frontend-issues.md` 中 26 条 minor 均为既有「页面组件超过 80 行」告警（P3 存量，不阻塞功能）。

## 3. 审计覆盖说明
- 前端页面矩阵：33 个业务路由 + 登录/注册/403 页，登录态（`VITE_AUTH_ENABLED=true`）下遍历；未登录直访 `/users` 重定向 `/login` 通过。
- 接口矩阵：宿主平台（platform stats / users CRUD / audit 列表与导出 / traces 列表+树+详情+导出 / storage 上传+下载+列表+预签名+删除 / ops 状态+日志+冒烟 / oidc）+ L0–L5 与 workspace 全部端点（91 次真实调用，含真实 LLM 推理、SSE 任务、审批、调度、检索、评测基线），72/72 清单端点全覆盖。
- 数据一致性：PG（鉴权/审计/Trace/Storage 元数据/各层 schema）、Redis（限流桶）、RabbitMQ（调度与事件消费者）、SeaweedFS（对象上传/删除/预签名）、Loki/Prometheus（`smoke-infra local` 43 项）均验证。

## 4. 改动文件
- `scripts/db-migrate.sh`（Nacos 首次管理员预置）
- `scripts/up.sh`（ADMIN_TOKEN 默认、dev-local Trace 后端=db）
- `scripts/smoke.sh`（Trace 后端解析 Nacos）
- `deploy/nacos/import.sh`（登录 403 重试）
- `deploy/nacos/configs.yml`（l3 SSRF 白名单）
- `L1-model-gateway/gateway/core/auth.py`（初始 Key 配额）
- `L3-workflow-orchestration/migrations/V4__scope_workflow_graph_keys_by_workflow.sql`（新增）
- `L3-workflow-orchestration/workflow_engine/store/postgres.py`（图主键作用域化）
- `L3-workflow-orchestration/workflow_engine/config.py`、`steps/tool_step.py`（SSRF 白名单）
- `L4-application-knowledge/app_server/api/routes_coding.py`（NameError）
- `L4-application-knowledge/app_server/core/spaces/engine.py`（rerank 索引）
- `platform_bridge/storage_client.py`（tenant 遮蔽）
- `platform-services/api-gateway/.../GatewayNormalizationConfig.java`（OIDC 路由拆分）
- `admin/tests/e2e/run-calls.mjs`（新增前端接口全量调用审计脚本）
