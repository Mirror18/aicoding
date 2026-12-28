# Findings

## 环境现状（2026-12-28 调研）
- 13 个 aicoding 基础设施容器在运行（healthy）；本地 L0–L5/ops + Java 5 服务进程在运行（dev-local 形态）。
- 存在三套 compose 项目名的历史卷：`aicoding_*`、`aicoding-app_*`、`aicoding-infra_*` —— 清空需按 `grep aicoding` 兜底。
- 本地无根 `.env`（仅 `.env.example`），脚本走默认值；`scripts/load-env.sh` 只填充未设置的 env。
- L0 模型已存在：`L0-inference-engine/models/Qwen3-0.6B`（1.5G）。
- 仓库已有：`scripts/dev-up.sh`（dev-local 全栈）、`scripts/smoke-infra.sh local`、`scripts/smoke-platform.sh`、`scripts/smoke.sh`。
- 前端能力清单：33 页、72 个声明端点（`docs/frontend/frontend-api-inventory.json`）；
  现有 e2e `admin/tests/e2e/run.mjs` 仅页面遍历 + 3 个交互，不做业务 CRUD，不记录调用矩阵。
- 既有 `reports/frontend-issues.md`（2026-12-28）记录 7 阻断（L4 500、L0 503），为旧运行态产物，清空后重新生成。
- 历史计划 `2026-12-28-admin-frontend-capability-checklist` 标为完成，但该报告与当前代码状态需在本轮实测复核。

## 本轮清空数据后实测（2026-12-29）
- 空库 Nacos `users` 无账号 → import.sh 403（B1）；已在 db-migrate 预置 + import 重试。
- dev-local 下 L0 默认 file Trace，导致全链路 Trace 缺 L0（B7）。
- L3 workflow_nodes 全局主键导致多工作流同名步骤冲突（B3）；SSRF 白名单未配 L4 回调（B4）。
- L4 coding list_patches NameError（B5）、rerank 索引 TypeError（B10）。
- platform_bridge.storage_client 的 tenant 遮蔽函数（B6）。
- gateway auth 路由 stripPrefix 误伤 /userinfo、/.well-known（B8）。
- L1 初始 Key rpm 60 在 L4 首次批量嵌入即 429（B9）。
