# 文档导航（唯一口径入口）

本目录按职责分为**现行口径（唯一真相源）**、**操作与工程文档**、**历史归档**三类。
同一事实只在一处写全，其他文档只放链接，不复制表格与结论。

## 一、现行口径（唯一真相源）

| 主题 | 唯一真相源 | 说明 |
|---|---|---|
| 全景图、三层裁决、快速入口 | [`../README.md`](../README.md) | 项目总纲 |
| 外部统一契约、鉴权边界、网关归一化、Nacos 配置原则 | [`api-conventions.md`](api-conventions.md) | `api-gateway` + `auth-service` 负责平台鉴权与规范化；L1 `sk-aic-*` 为层内能力 |
| 网关外部路由、协议豁免、Nacos dataId 清单 | [`api-inventory.md`](api-inventory.md) | 不重复规范条款；外部 OpenAPI 见 `docs/openapi/gateway.json` |
| 唯一错误码表（37 项） | [`api-error-codes.md`](api-error-codes.md) | 网关与 Java 公共库共用 |
| 层间原生契约、Trace/日志/存储事件格式、独立运行 | [`integration.md`](integration.md) | L0–L5 各自原生协议，不夹带平台包络 |
| 各层能力核心与整层/组件替换入口 | [`layer-replacement-guide.md`](layer-replacement-guide.md) | 替换约束是层原生契约 |
| 测试策略与全栈入口 | [`testing.md`](testing.md) | `scripts/test-all.sh` 覆盖 L0–L5、Java、admin、契约门禁 |

## 二、操作与工程文档（非口径源）

- [`adr/`](adr/)：架构决策记录（0001 分层路线、0002 前端分层、0003 视图瘦身与鉴权口径修订、0004 三组件数据分工与无隐式兜底）。
- [`explanation/前后端架构图.md`](explanation/前后端架构图.md)：以代码为准的全栈 / 前端分层 / 网关边界 / L0–L5 / 平台与数据 / 初始化链架构图（Mermaid）。
- [`frontend/capability-checklist.md`](frontend/capability-checklist.md)：admin 前端页面与端点清单（自动生成）。
- [`frontend/ux-governance-audit.md`](frontend/ux-governance-audit.md)：admin 前端体验治理审计标准（七维评分 / L1-L4 成熟度 / P0-P2 门禁 + 自动快照）。
- [`plans/2026-12-28-网关统一契约与Nacos配置化落地计划.md`](plans/2026-12-28-网关统一契约与Nacos配置化落地计划.md)：P0–P4 实施记录（已完成）。
- [`plans/2026-12-28-三组件数据分工与PG/Redis去兜底重构计划.md`](plans/2026-12-28-三组件数据分工与PG/Redis去兜底重构计划.md)：Redis/PG/Nacos 职责划分与去兜底实施记录。
- [`plans/2026-12-29-中间件与基础设施收口设计.md`](plans/2026-12-29-中间件与基础设施收口设计.md)：七类中间件运行态审计结论、配置单一真相源与 P0–P2 收口设计（含功能级验收门禁）。
- [`reports/`](reports/)：2026-12-27 各阶段交付报告（T1–T5，历史交付记录）。
- [`openapi/gateway.json`](openapi/gateway.json)：网关外部 OpenAPI 真相源；`l1..l5.json`、`platform-services.json` 为内部参考。
- [`../admin/README.md`](../admin/README.md)：admin 前端工程与运行方式。

## 三、历史归档（[`archive/`](archive/)）

以下文档仅作演进追溯，**不作为现行口径**：早期分层架构审计、数据库设计审计、微服务转型 v3 方案与落地计划、
逐层包络化治理计划、前端契约旧版设计、旧问题清单与质量基线。现行口径一律以上表「现行真相源」为准。
