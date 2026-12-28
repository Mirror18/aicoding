# Progress Log

## Session: 2026-12-28（网关统一契约与 Nacos 配置口径文档修订）

### 口径裁决（来自用户）
- 鉴权边界：`api-gateway` + `auth-service` 两个平台微服务；前端全部经网关，不鉴权接口走网关白名单；L1 `sk-aic-*` 是 L1 层内鉴权，替换不可绕过。
- 入参/出参规范化统一放 `api-gateway`；各层面向可替换的 GitHub 同类项目原生契约。
- 配置归 Nacos 统一化，内部禁止硬链接与硬配置。
- L0–L5 每层独立可运行、可整体替换。

### 已修改文档
- 重写真相源：`README.md`、`docs/api-conventions.md`、`docs/api-inventory.md`、`docs/integration.md`、`docs/layer-replacement-guide.md`、`docs/adr/0003-渐进式视图瘦身与鉴权口径统一.md`。
- 归档去重：`docs/frontend/api-contract-design.md`、`reports/unified-api-governance-plan.md`、`docs/architecture-audit.md`、`docs/database-design-audit.md`、`docs/plans/2026-12-27-分层架构转微服务架构方案.md`、`docs/plans/2026-12-28-微服务平台侧落地计划.md`、`L4-application-knowledge/README.md`。
- 新增唯一实施计划：`docs/plans/2026-12-28-网关统一契约与Nacos配置化落地计划.md`（P0–P4，无重复内容）。

### 验证
- 全仓 Markdown 相对链接断链 0。
- `python3 scripts/check-api-contracts.py` 通过（6 份 OpenAPI）。
- `PWF_PLAN_ID` 指向 `2026-12-28-nacos`。
