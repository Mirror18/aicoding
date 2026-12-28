# 三组件数据分工与 PG / Redis 重构计划（唯一口径 · 无隐式兜底）

> **历史记录（非现行口径）**：本计划中的具体配置设计（如 Nacos 承载网关路由、`mcp-servers.yaml` 保留等）已被 2026-12-29 收口方案取代；当前配置分层以 `docs/api-conventions.md` §6、`docs/api-inventory.md` §2 与 `docs/plans/2026-12-29-中间件与基础设施收口设计.md` 为准。


> 备注（2026-12-29）：§3.4 的 L3 幂等 Redis 缓存本轮**未实施**（见
> [`2026-12-29-中间件与基础设施收口设计.md`](2026-12-29-中间件与基础设施收口设计.md) §8.3），
> 其余 Redis/PG/Nacos 收口项已按新方案落地。
> 生效日期：2026-12-28  
> 适用范围：PostgreSQL / Redis / Nacos 三者职责划分；PG 规范化剩余项；Redis 全新设计；配置与依赖「单一口径 + 显式失败」。

---

## 一、三组件唯一职责口径（一句话原则）

| 组件 | 放什么 | 不放什么 | 判定口诀 |
|---|---|---|---|
| **Redis** | TTL 自动过期的短期状态；高并发原子计数/锁；可重建的缓存副本 | 审计留痕、关系 JOIN、长期统计 | 「过期就没了 → Redis」 |
| **PostgreSQL** | 持久化真相源、事务一致性、关系查询、历史与审计 | 带 TTL 的短命令牌、限流计数、缓存副本 | 「要留痕/要 JOIN → PG」 |
| **Nacos** | 部署与环境级配置、服务发现、可热更新的阈值/开关 | 业务数据（Prompt 正文、评测用例、租户配额、明文密钥） | 「改完要热生效 → Nacos」 |

### 1.1 Redis Key 命名空间与 TTL 规范（唯一前缀表）

| 前缀 | 用途 | 归属服务 | TTL |
|---|---|---|---|
| `aicoding:auth:refresh:{sha256}` | refresh token → `{username,tenant}` | auth-service | 7d |
| `aicoding:auth:code:{code}` | PKCE 授权码 | auth-service | 5m |
| `aicoding:rl:{client}` | 网关令牌桶 | api-gateway | 窗口级 |
| `aicoding:l1:rpm:{key_id}` | L1 每 Key RPM 滑动窗口 | L1 | 窗口级 |
| `aicoding:l1:quota:{key_id}:{day}` | L1 当日 token 在途预扣 | L1 | 2d |
| `aicoding:idem:{tenant}:{key}` | 网关幂等响应缓存 | api-gateway | 取 Nacos `idempotency.ttl-seconds` |
| `aicoding:l3:idem:{idempotency_key}` | L3 步骤幂等响应缓存 | L3 | 取记录 `expires_at` |
| `aicoding:cache:{domain}:*` | 热配置/目录缓存（Prompt、模型列表） | 各层 | 5m，主动失效 |

### 1.2 兜底政策：**单一口径 + 显式失败/显式告警**

> 不允许多口径并存，不允许静默兜底。两种允许的降级方式，必须二选一并在代码注释与日志中写明：
> - **硬失败（Fail-fast）**：依赖缺失/连接失败 → 启动失败或请求 503，不猜默认值；
> - **显式降级（Fail-visible）**：必须同时满足 ① 结构化 warning 日志（`event=degrade component=... reason=...`）② 响应/记录中带 `degraded=true` 标记。

| 依赖 | 策略 | 具体要求 |
|---|---|---|
| Redis（auth refresh/code） | **硬失败** | Redis 不可用 → 登录/刷新/登出返回 503；不做 PG 兜底 |
| Redis（L1 限流/配额） | **硬失败** | 限流器不可用 → 拒绝请求并告警，不放开限流 |
| Redis（网关幂等/令牌桶） | **硬失败**（幂等）/ 显式降级（剩余量展示头） | 幂等缓存不可用 → 503；`X-RateLimit-Remaining` 读取失败仅告警并省略该头 |
| Redis（L3 幂等缓存） | **显式降级** | 缓存不可用 → 回落 PG 精简表判定，日志 `event=degrade component=l3_idem_cache reason=redis_unavailable` |
| PostgreSQL | **硬失败** | 各层 `verify_schema`/`init()` 失败直接抛错退出 |
| Nacos | **硬失败（微服务模式）/ 显式降级（单机模式）** | `AICODING_NACOS_SERVER` 已设置但拉取失败 → 启动失败；未设置（单机独立运行）→ 用本地 TOML/环境变量并打 `event=degrade component=nacos_config reason=not_configured` |

---

## 二、PostgreSQL 剩余项（承接上一轮「去 JSONB + 本地文件入库」，尚未收尾）

### 2.1 已完成（无需再做）
- 全库 25 处业务 JSONB 已移除，仅保留 `platform.outbox.payload`、`platform.dead_letter.payload` 两处事件信封；
- 已建 60 张关系表（含 `auth.tenants/permissions`、`billing.*`、`prompt.*`、`eval.*`、`l4.chat_feedbacks`、`l4.space_stats_daily`）。

### 2.2 尚未完成 —— 代码与 DDL 未对齐的 5 项（必须收尾）

| # | 未完成项 | 现状 | 本轮要求 |
|---|---|---|---|
| **P1** | **L1 `postgres.py` 仍写旧 JSONB 列** | 代码仍 `INSERT ... models, model_map, model_types, extra_headers`，而 V5 已删这些列 → **集成测试 2 个失败** | 改写 `seed_backends/replace_backends/create_backend/update_backend/_row_to_backend`：主表写 `l1.backends`，子表写 `l1.backend_models`（含 alias/model_type/context_window）、`l1.backend_headers`；读时 JOIN 组装回 `BackendRecord`（对外 API 形状不变） |
| **P2** | **L4 `repository.py` / `engine.py` 仍读旧 JSONB 属性** | 仍用 `row.config`、`row.extra`、`row.input_params`、`row.degraded`、`row.input_payload/output_payload`、`row.entailment`、`row.selected_space_ids` → **测试 11 个失败** | 全部改为新列：`spaces` 平铺列；`source_artifacts` 平铺列；`chunks` 平铺列；`tasks` 的 `query/target_space_id/task_mode/max_depth/is_degraded/degraded_reason`；`task_steps` 的 `action_target/action_result` + `task_step_arguments`；`task_citations` 的 `entailment_score/verifier_model/entailment_label`；`chat_threads` 用 `l4.chat_thread_spaces` 关联表 |
| **P3** | **L4 兼容性外壳** | 对外 Pydantic 模型（`SpaceRead.config`、`TaskRead.input_params`、`TaskStepEvent.input_payload` 等）被 API/前端契约依赖 | **保留对外 JSON 形状不变**：DB 读写走新列，序列化层把平铺列聚合回原字段（单一口径在 DB，兼容只在边界），并在 `docs/database-redesign-relational-schema.md` 注明 |
| **P4** | **L3 `postgres.py` 仍写旧 JSONB 列** | 仍写 `spec_json/context_json/input_json/output_json/payload_json`，V2 已删 → L3 集成测试会失败（当前 conftest 只跑 V1 未暴露） | 改写为 `l3.workflow_nodes` + `l3.workflow_edges`（`WorkflowRecord.spec_json` 读写时在仓储层双向映射）、`l3.workflow_run_variables`（`context` 映射）、`step_runs.input_summary/output_summary`、`approvals.action_code/target_resource/reason`、`schedules.target_workflow_args`、`idempotency_records.cached_response` |
| **P5** | **Java 平台服务仍读写旧 JSONB 列** | `audit-service` 写 `audit.logs.detail`（列已删）；`trace-service` 查 `traces.spans.attrs`（列已删）；`auth-service` 写 `audit.logs.detail` | 改 `audit-service`：写平铺列 `client_ip/user_agent/http_method/request_path/entity_id/old_value/new_value`；改 `trace-service`：`tree` 关联 `traces.span_attributes` 聚合返回 `attrs` 字段（对外形状不变），`export` 同步；改 `auth-service` 的 `insertAudit` 写平铺列 |

### 2.3 本轮新增的 PG 结构调整（配合 Redis 下沉）

| 变更 | DDL |
|---|---|
| **删除 `auth.oauth2_tokens`** | `DROP TABLE IF EXISTS auth.oauth2_tokens;`（refresh 全量下沉 Redis，不做 PG 兜底） |
| **删除 `auth.oauth2_codes`** | `DROP TABLE IF EXISTS auth.oauth2_codes;`（PKCE 授权码 → Redis） |
| **删除 `platform.idempotency_keys`** | `DROP TABLE IF EXISTS platform.idempotency_keys;`（全仓库无引用，网关幂等走 Redis） |
| **`l3.idempotency_records` 精简** | 去掉 `output_json`，改 `cached_response TEXT`（只存元数据+状态+过期时间，响应体缓存到 Redis `aicoding:l3:idem:*`） |
| **`traces.span_attributes` 补索引** | 已有 `(attr_key, attr_value)`，补 `(trace_id, span_id)` 主键即可 |

---

## 三、Redis 全新设计

### 3.1 auth-service：refresh token / 授权码下沉
- `pom.xml` 增加 `spring-boot-starter-data-redis`；
- `AuthController.tokenPayload`：`SET aicoding:auth:refresh:{sha256} "{username}|{tenant}" EX 604800`；
- `refresh()`：`GETDEL`（原子消费，天然防并发重复刷新）→ 校验用户 `enabled` → 签发新对；
- `logout()`：`DEL aicoding:auth:refresh:{sha256}`；
- Redis 不可用：抛 `ApiException(503, ...)`，**不回落 PG**；
- 登录/刷新/登出审计继续写 `audit.logs`（已有，留痕不丢）。

### 3.2 api-gateway：幂等 TTL 对齐 Nacos
- `GatewayIdempotencyService.TTL` 由硬编码 10 分钟改为读 `aicoding.gateway.idempotency.ttl-seconds`（Nacos 已配 3600）；
- 幂等缓存 Redis 失败 → 503 `DEPENDENCY_UNAVAILABLE`（硬失败，不放过重复写）；
- `IdentityHeaderFilter` 读 `aicoding:rl:*` 失败 → 告警并省略 `X-RateLimit-Remaining`（显式降级）。

### 3.3 L1：限流/配额硬失败化
- `RateLimiter` Redis 连接失败不再抛裸异常给调用方吞掉，统一转换为 503 + `event=degrade component=ratelimit reason=redis_unavailable`；
- 保持 Lua 原子脚本不变（现状已合理）。

### 3.4 L3：幂等缓存 = Redis 加速 + PG 精简表兜底
- 读：先 `GET aicoding:l3:idem:{key}`；miss 则查 `l3.idempotency_records`（精简表）；
- 写：PG 精简表原子抢占（保持 Durable 语义不变）+ 完成后 `SET` 响应体到 Redis（TTL = `expires_at`）；
- Redis 不可用：只告警 `event=degrade component=l3_idem_cache reason=redis_unavailable`，流程走 PG，不中断。

### 3.5 热缓存（可选，随 Prompt/模型目录接入时加）
- `aicoding:cache:prompt:{code}` → 激活版本正文（TTL 5m，后台改版本时 `DEL`）；
- `aicoding:cache:l1:models` → `/v1/models` 聚合结果（TTL 60s）。

---

## 四、Nacos 去重（消除双真相源）

| 项 | 动作 |
|---|---|
| `eval-suites.yaml` | **从 `deploy/nacos/configs.yml` 删除**（套件/用例已在 `eval.suites`、`eval.cases`；Nacos 只保留 `active-suite` 指针，写入 `l5.yaml`） |
| `l2.yaml` 的 `default-system-prompt` | **删除**，改为 `prompt-code: agent.default` 引用键（正文只在 `prompt.template_versions`） |
| `mcp-servers.yaml` | 保留（部署期工具清单，属 Nacos 职责） |
| `configs.yml` 同步 | `scripts/check-api-contracts.py` 的 `check_nacos_config` 增加禁止出现 `eval-suites.yaml`、`default-system-prompt` 的校验 |
| Nacos 读取桥接 | 明确：`platform_bridge/nacos_config.py` 目前仅 trace/audit/storage 客户端在用，L1/L2/L3/L4 未接入 → **本轮明确「单一口径」：微服务模式（设置了 `AICODING_NACOS_SERVER`）下 Nacos 拉取失败必须启动失败；单机模式未设置时走本地 TOML 并打 degrade 日志**（不新增隐式兜底） |

---

## 五、验收清单（逐项可测）

1. `L1 pytest`：`test_store.py` 全绿（JSONB 列已不存在，读写走子表）；
2. `L4 pytest`：`test_store.py` / `test_api.py` 全绿（新列 + 关联表 + 兼容序列化层）；
3. `L3 pytest`：集成测试全绿（nodes/edges/variables/精简幂等表）；
4. `platform-services` 编译通过，`auth-service` refresh 走 Redis（重启 Redis 后 refresh 失效属预期）；
5. PG 全库 `information_schema.columns WHERE data_type='jsonb'` 只剩 2 行（outbox/dead_letter）；
6. `auth.oauth2_tokens`、`auth.oauth2_codes`、`platform.idempotency_keys` 已删除；
7. Nacos 配置里不再出现 `eval-suites.yaml` 与 `default-system-prompt`；
8. `scripts/check-api-contracts.py` 通过（含新增 Nacos 去重校验）；
9. 兜底政策自查：每条降级路径都能在日志里 grep 到 `event=degrade` 或直接 5xx。
