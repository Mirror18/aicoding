# Task Plan: 全项目统一契约与分层治理（v4，已全部完成）

## Goal
以统一契约管理整个项目（Java 平台服务 + L0–L5 + admin 前端）：协议兼容层遵循协议原生标准，平台管理面与业务接口统一入参/出参包络、错误码、分页、鉴权；先清空当前剩余问题，再补全安全、契约治理与可观测。

## Next Step
全部阶段完成；向用户汇报全层验收结果与统一契约落地清单。

## Current Phase
Phase 12

## Phases

### Phase 1–7: 审计、调研、规范定稿、P0 实施与 v3 口径修订
- [x] 16 维度审计、行业规范调研、规范与错误码定稿
- [x] Java 公共骨架 + 5 服务全量 DTO/校验/包络/鉴权 + 网关鉴权默认开 + 测试 Token 脚本
- [x] Python 层统一包络、错误码、L3 请求模型化、客户端解包
- [x] v3 分层契约矩阵与本地开发环境定义
- **Status:** complete

### Phase 8: S1 清空当前剩余问题
- [x] R1 `docs/api-conventions.md` 改为分层契约矩阵；`envelope.py` 用 `PROTOCOL_NATIVE_PREFIXES` 显式路径豁免替代内容猜测
- [x] R3 L2 sandbox 容器前缀隔离（`aicoding-l2-sbx-`），L2 10 个失败转绿
- **Status:** complete

### Phase 9: S2 前后端契约闭环
- [x] R2 `admin/src/shared/api/client.ts` 包络解包 + `bizCode`/`traceId` + 协议原生直通
- [x] `admin/tests/unit/api-envelope.test.ts` 7 项单测；契约测试升级为统一契约/错误码/路径一致性校验
- [x] admin `npm run test`/`build`/`check:arch` 全绿
- **Status:** complete

### Phase 10: S3 安全加固
- [x] SSRF 防护（L3 HTTP 工具、L4 爬虫）：拒私网/环回/保留地址、DNS 解析后校验、测试白名单环境变量
- [x] `IdempotencyFilter`（Java 公共模块）：POST `Idempotency-Key` 与 `40903 IDEMPOTENCY_CONFLICT`
- [x] 网关 `X-RateLimit-Limit/Remaining/Reset` 头与可配置限流参数
- [x] Python 审计写失败改 `logger.error` 告警
- **Status:** complete

### Phase 11: S4 契约治理
- [x] `docs/openapi/{l1,l2,l3,l4,l5,platform-services}.json` 6 份 OpenAPI 聚合
- [x] `scripts/check-api-contracts.py` lint + breaking-change diff 门禁
- [x] `.github/workflows/unified-api-contract.yml` + `admin-frontend.yml` 接入门禁
- [x] `docs/api-inventory.md` 全项目 API 清单与版本/弃用约定
- **Status:** complete

### Phase 12: S5 体验与可观测
- [x] `platform_bridge/response_enhancements.py`：GET JSON 的 GZip、ETag/304、`fields` 部分响应
- [x] `PlatformTraceSpanFilter`：Java 平台服务 Trace span 落盘
- [x] `PlatformMetricsController` + Prometheus `aicoding-platform-api` job
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 统一标准是给整个项目定规则，连带前端一起修改 | 用户明确 |
| L0/L1 OpenAI 兼容入口保持协议原生，不套管理面包络 | 用户明确「L1 的包络其实没有必要」 |
| 其他层统一入参/出参包络 | 用户明确「包络是统一输入和输出格式」 |
| 本地开发环境：Docker 仅基础中间件，业务本地启动 | 用户明确 |
| 业务错误用非零整数 `code` + `error.code` 字符串；鉴权开启 + 测试 Token | 用户确认 |
| 分层契约矩阵（docs/api-conventions.md §0） | 统一化管理，避免各层乱糟糟 |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| `find platform-services -path '*/src/*'` 混入 `.venv` | 改用 `-path '*/src/main/*'` |
| GitHub 限流 / raw 404 | 改用官网与 raw.githubusercontent.com 原文 |
| L2/L3/L4 丢失 `app = FastAPI(...)` | 恢复 `create_app` 中 FastAPI 实例构造 |
| L1 span 测试与包络中间件冲突 | `TraceMiddleware` 回写 `request.state.span_id`；L1 数据面保留原生响应 |
| L2 10 个 sandbox 测试失败 | `aicoding-l2-` 前缀与 compose 服务冲突，改 `aicoding-l2-sbx-` 隔离 |
| SSRF 拦截导致测试域名 `tool.test`/`example.com` 被拒 | 引入 `AICODING_SSRF_ALLOWED_HOSTS` 测试白名单（conftest 设置） |
| ASGI 响应增强中间件干扰 POST 请求体 | 改为仅 GET 生效的 FastAPI http 中间件 |

## Final Verification
- Java `mvn test`：BUILD SUCCESS，4 tests
- L1：95 passed, 1 skipped
- L2：171 passed
- L3：221 passed
- L4：104 passed
- L5：97 passed
- admin：24 tests passed，`vue-tsc` + `vite build` + `check:arch` 通过
- `python3 scripts/check-api-contracts.py`：6 份 OpenAPI 门禁通过
