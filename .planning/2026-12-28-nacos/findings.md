# 架构口径裁决（2026-12-28，用户明确）

> 本文件是后续文档修订与整改计划的**唯一口径裁决**，覆盖旧文档中所有与之冲突的表述。

## 1. 鉴权边界

- **微服务鉴权只由 `api-gateway` + `auth-service` 两个平台微服务承担**。所有外部请求一律先经过 `api-gateway`，不存在绕过网关直连内部服务的路径；即使某接口本身不鉴权，也是由网关白名单放行后转发。
- **L1 模型网关的 API Key 鉴权是 L1 这一层自身的能力**（`sk-aic-*` 资产、限流/配额/用量/成本），属于「层内契约」，不是平台鉴权，后续替换 L1 时不可绕过——任何替换实现都必须提供等价的 LLM 数据面鉴权与计量能力。
- 因此：**平台层不再要求 L2/L3/L4/L5 实现 JWT 解析、RBAC、租户校验**（那些是网关职责）；`platform_bridge/auth.py` 的 `get_principal`/`require_roles`/`require_tenant` 不作为平台鉴权基线。
- 旧文档中「L2–L5 校验网关注入头」「内部令牌 + 网络隔离」「层内不做 JWT 中间件」等互相冲突的表述统一收敛到本条：网关负责认证/授权/身份头注入，层内只消费（或不消费）可信身份头，**不自建鉴权体系**。
- 内部服务间调用（如 L3 → L4 `/internal/orchestration/tasks/*`）属于内网信任边界，不引入额外服务间 Token；对应的网关白名单由网关配置统一管理。

## 2. 入参/出参规范化归网关

- 既然所有请求都先走 `api-gateway`，**入参校验与出参包络/错误码/分页/限流头/Trace 头等规范化统一在 `api-gateway` 完成**。
- 每层内部按照「可替换的 GitHub 同类项目所能约束的规范」实现（各层自带 OpenAI 兼容协议或自身标准 REST 契约），不为平台包络而改造每个层实现；网关是「外部统一契约 ↔ 各层原生契约」的唯一适配与规范化边界。
- 结论：此前给 L1–L5 逐层安装 `platform_bridge.envelope`、`response_enhancements`、`response_enhancements` 的「全层包络化」方向废弃，改为网关统一规范化。L1 的 OpenAI 协议原生入口仍由 L1 自身保证协议兼容（含 `sk-aic-*` 鉴权）。

## 3. 层的定位与可替换性

- L0–L5 虽然部署在微服务体系的节点中，**每层都是独立可运行、可独立交付的单元**，有需求可整体替换为 GitHub 上提供相同能力的成熟项目（vLLM/LiteLLM/Agents SDK/Temporal/Promptfoo 等）。
- 替换约束是「层对外契约」，而不是「接入平台包络」：
  - L0/L1 对外 OpenAI 兼容协议（L1 额外含 `sk-aic-*` 数据面鉴权与计量）；
  - L2/L3/L4/L5 对外各自原生 REST/CLI/SSE 契约；
  - 层间依赖仅通过各层对外契约 + 环境变量/配置中心进行，不跨层 import。
- 因此各层文档（BOUNDARY/ARCHITECTURE/CONVENTIONS/integration/layer-replacement-guide）描述的是**该层自身契约与替换入口**，不再夹带平台包络/平台鉴权要求。

## 4. 配置管理：Nacos 统一化，去掉硬链接与硬配置

- 内部服务之间**不允许硬编码地址、硬链接、硬配置**（如 `127.0.0.1:8100`、`http://l1-gateway:8100`、`host.docker.internal.invalid:8000`、`SetRequestHeader` 写死令牌）。
- 有 Nacos 作为统一配置中心与注册中心：**服务发现用 Nacos 服务名，配置用 Nacos dataId/group 统一下发**；配置归属于相同的层级/服务作用域（`common.yaml` + `<service>.yaml`），不散落在各层 `.env`/`toml`/compose 环境变量中。
- 唯一允许的「硬编码」是：Nacos 入口地址本身与本地独立运行（脱离微服务体系）时的默认开发配置；微服务模式下一律从 Nacos 读取。
- 后续所有文档与计划中的地址、端口、凭据、后端配置统一表述为「从 Nacos `<dataId>` 读取 / Nacos 服务名」，不再列具体 IP:端口常量表。

## 5. 文档修订与去重原则

- 先改文档，再列计划；不保留重复内容与互相矛盾的口径。
- 单一真相源分工：
  - `docs/api-conventions.md`：外部统一契约（网关规范化规则 + 协议兼容层豁免 + 网关白名单与鉴权边界 + 配置管理原则）；
  - `docs/api-error-codes.md`：唯一错误码表（保持 37 项与网关/公共库一致）；
  - `docs/api-inventory.md`：外部网关路径清单与契约类型（不重复规范正文）；
  - `docs/integration.md`：层间原生契约与可替换性（不重复平台契约）；
  - `docs/layer-replacement-guide.md`：各层能力核心与替换入口（对齐新口径）；
  - `README.md`：全景与快速入口（不重复细节）；
  - `docs/adr/0003-...md`：修断链、更新鉴权口径；
  - `docs/frontend/api-contract-design.md`：并入 `api-conventions.md`/`api-inventory.md` 后归档或瘦身为指针；
  - `reports/unified-api-governance-plan.md`、`docs/plans/*`、`docs/architecture-audit.md`、`docs/database-design-audit.md`：标注历史状态/归档或精简，不再作为口径源。
- 不出现重复的表格/清单：同一事实只在一处写全，其余只放链接。
