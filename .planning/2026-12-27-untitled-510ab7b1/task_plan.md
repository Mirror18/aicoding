# Task Plan: 全层级解耦整改（L0–L5 独立运行与去硬编码）

## Goal
让 L0–L5 每层都能真正脱离其他层单独运行，消除跨层硬编码与隐式耦合，统一 Trace 契约，补齐配置化与鉴权。

## Next Step
全部完成；可交付。

## Current Phase
Phase 5 (complete)

## Phases

### Phase 1: L4 独立运行与内部回调鉴权
- [x] L4 新增 `orchestrator_mode` 配置（`local` / `l3`），默认 `l3` 保持全链路语义
- [x] 抽出通用编排端口 `TaskOrchestrator`（`port.py`），L3 实现收敛为适配层
- [x] 实现 `LocalTaskOrchestrator` 进程内适配器；`AICODING_ORCHESTRATOR_MODE=local|l3` 切换
- [x] 参数化 L4→L3 工作流 ID 与 L2 沙箱工具名；`/internal/orchestration/*` 保持无鉴权
- [x] 补 L4 单测/集成测试覆盖 local 模式与鉴权
- **Status:** complete

### Phase 2: L1 出厂预设与默认凭据去耦合
- [x] `l0-local` 预设默认关闭，支持 `AICODING_L0_URL` 覆盖，由 `scripts/up.sh` 显式启用
- [x] 清理 L4 `default_key` 占位默认值
- **Status:** complete

### Phase 3: 配置与 Trace 契约统一
- [x] 清理 L0 死配置 `served_model_name`，Trace `model` 改由实际模型传入
- [x] 统一各层 Trace `kind` 白名单（补 `app_task`）与 `ts` 格式
- [x] 统一 Trace 目录默认解析与 `.env` 下层地址默认值处理
- **Status:** complete

### Phase 4: admin / ops 配置化
- [x] `ops/proxy.py` 服务清单可配置（默认保持当前 6 层）
- [x] admin 微模块剥离对 `@/host/*` 的直接依赖
- **Status:** complete

### Phase 5: 测试与文档收口
- [x] 各层单测/集成测试回归
- [x] 更新 `docs/integration.md`、`docs/architecture-audit.md` 与变更报告
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 保持跨层 HTTP + 环境变量通信，不引入跨层 import | 各层独立子项目/venv，契约解耦已达标 |
| L4 `orchestrator_mode` 默认 `l3` | 保持现有串联与冒烟语义，仅新增 local 模式供独立运行 |
| 仅 L1 数据面做 API Key 鉴权，其他层及内部回调不做鉴权 | 用户明确分层原则：各层功能明确、自由替换，对外通用接入与放出 |
| L4 核心仅依赖 `TaskOrchestrator` 端口，L3/Local 均为可替换适配器 | 更换编排引擎时只改适配层，不动 TaskManager/Profile |

## Errors Encountered
| Error | Resolution |
|-------|------------|
