> **历史归档（不作为现行口径）**：现行统一口径见 [`../README.md`](../README.md) 与 [`../api-conventions.md`](../api-conventions.md)。

# admin 前端接口契约设计（已归档 → 见统一契约）

> **归档说明（2026-12-28）**：本文内容已按网关统一契约口径合并至
> [`docs/api-conventions.md`](../api-conventions.md)（§0 边界、§4 鉴权、§7 前端消费口径）与
> [`docs/api-inventory.md`](../api-inventory.md)（§1 外部契约矩阵、§2 网关路径清单）。
> 本文不再维护，仅保留历史快照引用：`docs/frontend/openapi-snapshot.json`、`docs/frontend/frontend-api-inventory.json`。

## 现行口径摘要

1. **唯一入口**：前端所有请求打到 `api-gateway`（由 Nacos 配置目标，无硬编码地址），不存在直连内部服务；不鉴权接口由网关白名单放行转发。
2. **统一契约**：平台调用面由网关统一包络与错误码；L0/L1 OpenAI 兼容入口按服务+路径声明豁免，协议原生直通。
3. **鉴权**：`api-gateway` + `auth-service` 负责登录、JWT、RBAC 与租户；L1 数据面 `sk-aic-*` 是 L1 层内鉴权能力，不可绕过。
4. **配置**：端点、凭据、超时等由 Nacos 与登录态统一提供，禁止硬编码。

详见 [`docs/api-conventions.md`](../api-conventions.md) 与 [`docs/api-inventory.md`](../api-inventory.md)。
