# Task Plan: 全栈代码全貌与文档/契约/替换审计（2026-12-28）

## Goal
以代码为准，给出当前系统从前端到后端的全貌，并系统盘点文档整理/合并/归档、协议与规范缺口、各层替换残留问题；产出可复核的审计报告（不改业务代码）。

## Next Step
全部阶段完成；按 findings.md 的优先级实施整改或先定稿冲突口径。

## Current Phase
Phase 4

## Phases

### Phase 1: 代码全貌盘点
- [x] 前端 admin（146 源文件 / 统一 client.ts / moduleClient / RBAC / SSE）
- [x] 网关 api-gateway（路由、鉴权、限流、CORS、Trace 头）
- [x] platform-services（Java 5 服务、common 包络/异常/幂等/Filter）
- [x] L0–L5 与 platform_bridge（路由清单、包络、鉴权、Trace/Storage/Audit、响应增强）
- [x] 部署与脚本（compose、up.sh、smoke.sh、CI 工作流）
- **Status:** complete

### Phase 2: 文档与契约审计
- [x] 逐份核对 docs/、reports/、.planning/、README、各层 BOUNDARY/ARCHITECTURE
- [x] 检查 6 份 OpenAPI 快照与前端契约测试/CI 门禁的实际校验能力
- [x] 检查断链、重复标题、同源副本、口径冲突
- **Status:** complete

### Phase 3: 验证与证据固定
- [x] 运行 L1–L5 pytest、admin vitest、check-api-contracts.py 复核基线
- [x] 用最小 FastAPI 应用实测 response_enhancements 是否生效
- [x] 核对错误码表（Python/Java/Markdown 37 项一致，规范正文 1 处矛盾）
- [x] 核对 python 鉴权依赖/幂等/Trace 后端开关/Outbox 代码引用
- **Status:** complete

### Phase 4: 报告汇总与交付
- [x] 写 findings.md（10 项代码级缺陷 + 10 项规范缺口 + 替换清单 + 文档整理建议）
- [x] 向用户输出结构化审计结论与优先级
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 本轮只审计不改业务代码 | 用户要求「全貌 + 审计 + 是否还缺规范/替换问题」，未要求实施整改 |
| 以代码实测为准，不采信文档声明的「已完成」 | 发现多处文档声称完成但代码未生效（响应增强、鉴权、幂等、契约门禁） |
| 使用独立 planning 目录，不覆盖已完成的 backend-api-conventions-audit 计划 | 该计划 6/6 complete，本轮为新的全貌审计 |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| 系统 python3 无 fastapi | 用各层 `.venv/bin/python` 做实测与测试 |
| 初判「L4 嵌入仍为哈希」 | 复核 `embedding_provider.py` 后修正为「已实装 L1EmbeddingProvider，默认 l1，文档过时」 |
