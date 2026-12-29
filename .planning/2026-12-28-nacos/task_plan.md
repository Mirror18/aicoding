# Task Plan: 网关统一契约与 Nacos 配置口径文档修订

## Goal
按用户裁决把鉴权边界、网关归一化与 Nacos 配置化口径落到文档，去重归档旧文档，并产出唯一实施计划（不改业务代码）。

## Next Step
全部阶段完成；实施记录见 [`docs/archive/2026-12-28-网关统一契约与Nacos配置化落地计划.md`](../../docs/archive/2026-12-28-网关统一契约与Nacos配置化落地计划.md)，现行口径见 `docs/api-conventions.md` / `docs/api-inventory.md`。

## Current Phase
Phase 2（complete）

## Phases

### Phase 1: 口径裁决与文档修订
- [x] 写 `findings.md` 固定用户裁决
- [x] 重写 `README.md`、`docs/api-conventions.md`、`docs/api-inventory.md`、`docs/integration.md`、`docs/layer-replacement-guide.md`、`docs/adr/0003-...md`
- [x] 归档去重旧文档与修断链
- **Status:** complete

### Phase 2: 实施计划与验证
- [x] 产出唯一实施计划 `.planning/2026-12-28-nacos/task_plan.md`（P0–P4）
- [x] 验证断链 0、契约门禁通过
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 平台鉴权与规范化全归 `api-gateway` | 用户明确：前端全部经网关，L1 鉴权为层内能力 |
| 逐层包络化/逐层鉴权任务归档不执行 | 与网关统一契约重复且冲突 |
| 内部地址与配置全归 Nacos | 用户明确：不要硬链接与硬配置 |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| 归档说明中的相对链接路径错误 | 修正为相对当前文件目录，全仓断链归零 |
