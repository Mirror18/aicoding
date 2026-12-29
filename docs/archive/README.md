# 历史归档索引

> 本目录仅作演进追溯，**不作为现行口径或实施依据**。
> 现行口径见 [`../README.md`](../README.md)；文档总导航见 [`docs/README.md`](../README.md)。

## 一、实施计划与设计记录（已完成）

| 文档 | 主题 | 现行落点 |
|---|---|---|
| [`2026-12-28-网关统一契约与Nacos配置化落地计划.md`](2026-12-28-网关统一契约与Nacos配置化落地计划.md) | 网关统一契约与 Nacos 配置化 P0–P4 | [`../api-conventions.md`](../api-conventions.md)、[`../api-inventory.md`](../api-inventory.md) |
| [`2026-12-28-三组件数据分工与PG-Redis去兜底重构计划.md`](2026-12-28-三组件数据分工与PG-Redis去兜底重构计划.md) | Redis / PG / Nacos 职责划分与去隐式兜底 | [`../adr/0004-三组件数据分工与无隐式兜底.md`](../adr/0004-三组件数据分工与无隐式兜底.md)、[`../database-redesign-relational-schema.md`](../database-redesign-relational-schema.md) |
| [`2026-12-29-中间件与基础设施收口设计.md`](2026-12-29-中间件与基础设施收口设计.md) | 七类中间件运行态审计与收口设计（含功能级验收） | [`../integration.md`](../integration.md) §6、`scripts/smoke-infra.sh` |
| [`2026-12-29-清空数据本地全栈前端驱动联调审计计划.md`](2026-12-29-清空数据本地全栈前端驱动联调审计计划.md) | 清空数据后 dev-local 全栈联调与前端全调用审计 | [`../../reports/local-fullstack-audit.md`](../../reports/local-fullstack-audit.md) |

## 二、阶段交付报告（2026-12-27，T1–T5）

| 文档 | 主题 |
|---|---|
| [`2026-12-27-T1-存储层SQLite退役与PostgreSQL收口.md`](2026-12-27-T1-存储层SQLite退役与PostgreSQL收口.md) | SQLite 退役、统一 PostgreSQL |
| [`2026-12-27-T2-L1动态渠道网关与资产管理.md`](2026-12-27-T2-L1动态渠道网关与资产管理.md) | L1 动态渠道、加权路由与 Key 资产 |
| [`2026-12-27-T3-各微服务控制面API补齐.md`](2026-12-27-T3-各微服务控制面API补齐.md) | 各层控制面 API 补齐（含 L5 报表服务） |
| [`2026-12-27-T4-全链路Trace查询与Span树重组接口.md`](2026-12-27-T4-全链路Trace查询与Span树重组接口.md) | Trace 查询与 Span 树接口 |
| [`2026-12-27-T5-全层级管理后台前端与运维控制台.md`](2026-12-27-T5-全层级管理后台前端与运维控制台.md) | admin 统一控制台与 ops 运维代理 |

## 三、早期方案与审计（已取代）

| 文档 | 原主题 | 被何者取代 |
|---|---|---|
| [`2026-12-27-全层级管理后台前端设计与后端改造任务规划.md`](2026-12-27-全层级管理后台前端设计与后端改造任务规划.md) | 全层级后台 + 后端改造任务规划（T1–T5 来源） | [`../api-conventions.md`](../api-conventions.md)、[`../api-inventory.md`](../api-inventory.md) |
| [`2026-12-27-分层架构转微服务架构方案.md`](2026-12-27-分层架构转微服务架构方案.md) | 微服务转型 v3 方案（MinIO/OTLP/Keycloak 选型） | [`2026-12-28-微服务平台侧落地计划.md`](2026-12-28-微服务平台侧落地计划.md)、[`../integration.md`](../integration.md) |
| [`2026-12-27-文档架构与数据库设计补齐计划.md`](2026-12-27-文档架构与数据库设计补齐计划.md) | 文档架构与数据库设计补齐 | [`../database-redesign-relational-schema.md`](../database-redesign-relational-schema.md) |
| [`2026-12-28-微服务平台侧落地计划.md`](2026-12-28-微服务平台侧落地计划.md) | 平台侧 + 层内改造落地（v3） | [`../api-conventions.md`](../api-conventions.md)、[`../adr/0003-渐进式视图瘦身与鉴权口径统一.md`](../adr/0003-渐进式视图瘦身与鉴权口径统一.md) |
| [`2026-12-29-admin前端微服务配套补充方案.md`](2026-12-29-admin前端微服务配套补充方案.md) | admin 前端微服务配套补充 | [`../api-conventions.md`](../api-conventions.md) |
| [`api-contract-design.md`](api-contract-design.md) | 前端接口契约旧版设计 | [`../api-conventions.md`](../api-conventions.md)、[`../api-inventory.md`](../api-inventory.md) |
| [`architecture-audit.md`](architecture-audit.md) | 分层架构审计（2026-12-27） | [`../layer-replacement-guide.md`](../layer-replacement-guide.md) |
| [`backend-api-conventions-audit.md`](backend-api-conventions-audit.md) | 后端 API 规范审计（v2） | [`../api-conventions.md`](../api-conventions.md) |
| [`database-design-audit.md`](database-design-audit.md) | 数据库设计与文档架构审计 | [`../database-redesign-relational-schema.md`](../database-redesign-relational-schema.md) |
| [`frontend-issues.md`](frontend-issues.md) / [`frontend-issues.json`](frontend-issues.json) | 前端自动化问题报告（2026-12-28 运行态快照） | [`../../reports/frontend-issues.md`](../../reports/frontend-issues.md)（由 e2e 重新生成） |
| [`frontend-quality-baseline.md`](frontend-quality-baseline.md) | 前端质量基线（2026-12-28） | [`../../reports/frontend-issues.md`](../../reports/frontend-issues.md) |
| [`integration-report.md`](integration-report.md) | 全链路联调报告（2026-12-27） | [`../../reports/local-fullstack-audit.md`](../../reports/local-fullstack-audit.md) |
| [`unified-api-governance-plan.md`](unified-api-governance-plan.md) | 统一契约与分层治理计划（v4） | [`../api-conventions.md`](../api-conventions.md) |

## 说明

- 归档文档中出现的 `docs/plans/xxx`、`docs/reports/xxx`、`docs/frontend/xxx`、`reports/xxx` 为当时路径；
  相关文件已并入本目录或 [`../frontend/`](../frontend/)，正文保留历史原貌，不逐条改写，请以本索引与
  [`docs/README.md`](../README.md) 为准。
- 现行运行态审计产物统一放在根目录 [`../../reports/`](../../reports/)，由脚本重新生成，不手工维护。
