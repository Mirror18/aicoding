# aicoding

> 从推理引擎到评测飞轮的自研 AI 全栈工程：L0–L5 每层独立可运行、可整体替换，外加统一微服务平台与前端控制台。

## 文档导航（唯一口径入口）

完整导航见 [`docs/README.md`](docs/README.md)。按图理解前后端代码结构见 [`docs/explanation/前后端架构图.md`](docs/explanation/前后端架构图.md)。现行真相源（同一事实只在一处写全）：

| 主题 | 真相源 |
|---|---|
| 外部统一契约、鉴权边界、网关归一化、Nacos 配置原则 | [`docs/api-conventions.md`](docs/api-conventions.md) |
| 网关外部路径清单、协议豁免、Nacos dataId 清单 | [`docs/api-inventory.md`](docs/api-inventory.md) |
| 唯一错误码表（37 项） | [`docs/api-error-codes.md`](docs/api-error-codes.md) |
| 层间原生契约、Trace/日志/存储事件格式、独立运行 | [`docs/integration.md`](docs/integration.md) |
| 各层能力核心与整层/组件替换入口 | [`docs/layer-replacement-guide.md`](docs/layer-replacement-guide.md) |
| 测试策略与全栈入口 | [`docs/testing.md`](docs/testing.md) |
| 前端架构分层与 ADR | [`docs/adr/`](docs/adr/)、[`admin/README.md`](admin/README.md) |

**三条核心裁决**：
1. **鉴权只归 `api-gateway` + `auth-service`**；前端全部请求经网关，不直连内部服务，不鉴权接口由网关白名单放行。L1 数据面 `sk-aic-*` 鉴权/计量是 L1 层内能力，替换 L1 不可绕过。
2. **入参/出参规范化归 `api-gateway`**；各层保持可被 GitHub 同类成熟项目替换的原生契约，不为平台包络改造层内实现。
3. **业务配置归 Nacos**（`common.yaml` + `<service>.yaml` + 服务名发现）：共享 DB/Redis/RabbitMQ、模型/超时/限流/Trace/Storage/Audit/ops 均由 Nacos 下发；env/.env 仅放密钥与部署引导；TOML/`agent.toml` 仅作 standalone 兜底与 L2 MCP 静态清单（详见 `docs/api-conventions.md` §6）。

## 全景图（L0–L8）

```
L8 组织与治理     数字员工、审批流、成本归属、合规审计
L7 协议与市场     A2A、Agent Registry / 身份授权、Agent 市场、MCP+A2A 网关
L6 RL/后训练环境  RL 环境、reward verifier、合成数据
L5 评测飞轮       Trace 采集 → 评测集 → 自动评测 → 回归门禁 → 优化建议
L4 应用与知识     Deep Research / Coding Agent / 多知识空间 RAG
L3 工作流编排     Durable 执行、checkpoint/恢复、HITL 审批、重试、定时
L2 Agent 运行时   Agent loop、MCP 工具调用、沙箱执行、上下文压缩、记忆
L1 模型网关       多后端路由、限流配额、语义缓存、成本统计、OTel 追踪、sk-aic-* 鉴权
L0 推理引擎       模型加载、KV Cache 分页、continuous batching、prefix cache、Triton kernel、OpenAI API
```

本期做到 L5；L6–L8 为远期展望。

## 系统拓扑

```
admin (Vue3 控制台)
  └─▶ api-gateway（唯一外部入口：JWT/RBAC/租户、入参校验、出参包络、错误码、分页、限流头、Trace 头）
        ├─ auth-service（登录/注册/refresh/用户角色）
        ├─ trace / storage / audit / ops（平台横切服务）
        └─ L1 → L2 → L3 → L4（各层独立可运行、可整体替换）；L5 环绕 L2/L3 评测
```

- 平台服务与编排：`platform-services/`（Java 5 服务）、`docker-compose.infra.yml` + `docker-compose.app.yml`、Nacos 配置见 `deploy/nacos/`。
- 各层子项目：`L0-inference-engine/`、`L1-model-gateway/`、`L2-agent-runtime/`、`L3-workflow-orchestration/`、`L4-application-knowledge/`、`L5-eval-flywheel/`，每层自带 `BOUNDARY.md` 与 Diátaxis 文档。
- 各层独立运行与替换方案见 [`docs/integration.md`](docs/integration.md) 与 [`docs/layer-replacement-guide.md`](docs/layer-replacement-guide.md)。

## 快速启动

- 微服务栈（全容器 compose）：`./scripts/compose-up.sh`（基础设施 + Java 平台服务 + L1–L5 + 网关 + Nacos 注册 + `smoke-infra` 验收；地址与配置以 Nacos group `aicoding` 为准）。
- 本地开发栈（中间件 Docker + 应用本地进程，dev-local）：`./scripts/dev-up.sh`（Nacos group `aicoding-local`，与 compose 走同一功能路径）；停止：`./scripts/down.sh`。
- 独立/单测轻量栈：`./scripts/up.sh`（不接平台横切，JSONL trace 兜底）与 `./scripts/smoke.sh`（全链路冒烟）。
- 基础设施功能级验收：`./scripts/smoke-infra.sh compose|local`（PG/Redis/Nacos/RabbitMQ/SeaweedFS/Loki/Prometheus/Grafana 逐项真联通断言）；设计见 [`docs/plans/2026-12-29-中间件与基础设施收口设计.md`](docs/plans/2026-12-29-中间件与基础设施收口设计.md)。
- 前端：`cd admin && npm install && npm run build`；详细模式见 [`admin/README.md`](admin/README.md)。
- 测试：`scripts/test-all.sh`（全栈单一入口，见 [`docs/testing.md`](docs/testing.md)）。

## 非目标

- 不做模型训练与微调（L6 只做环境与数据）
- 不做多卡 Tensor Parallel / 分布式推理（L0 先单卡）
- 不追求兼容所有模型架构（先 Qwen3 系列）
- 不做生产级 HA / 多租户计费（各层按 MVP 收口）

## 历史文档归档

历史阶段文档已统一移入 [`docs/archive/`](docs/archive/)（含早期架构审计、微服务转型 v3 方案与落地计划、
逐层包络化治理计划、旧前端契约设计等），仅作演进追溯，不作为现行口径。
