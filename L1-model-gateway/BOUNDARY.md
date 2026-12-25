# L1 模型网关 · 最小 MVP 边界

> 定位：统一模型入口，屏蔽本地引擎与云端 API 的差异。

## 一句话目标

一个 OpenAI 兼容网关，能把请求路由到 L0 引擎 / Ollama / 云端 API，带 API Key 鉴权、
每 Key 限流与配额、用量与成本统计。

## 最小 MVP（必须做）

1. **OpenAI 兼容入口**：`/v1/chat/completions`、`/v1/models`，透传流式
2. **多后端路由**：配置化注册后端（L0 引擎、Ollama、云端 OpenAI 兼容 API），按模型名路由
3. **API Key 鉴权**：签发 / 校验 / 吊销，Key 绑定租户
4. **限流与配额**：每 Key 每分钟请求数 + 每日 token 配额，超限返回 429
5. **用量统计**：记录请求数、prompt/completion token、耗时、状态
6. **成本统计**：按后端单价计算花费，提供查询 API
7. **失败回退**：后端不可用时按配置回退到备用后端（至少支持 1 级回退）

## 不在最小 MVP 内（后续迭代）

- 语义缓存（先做精确匹配缓存即可，甚至不做）
- OpenTelemetry 全链路追踪（先记录请求日志）
- 管理后台 UI（先提供管理 API + CLI）
- 多租户计费/支付、复杂路由策略（按难度路由等）
- 多实例 HA、Redis 分布式限流（单进程内存限流即可）

## 验收标准（可测）

| 项 | 标准 |
|---|---|
| 路由 | 同一个网关按模型名分别路由到 L0 引擎、Ollama、云端，全部成功返回 |
| 鉴权 | 无 Key / 错误 Key 返回 401；吊销后立即失效 |
| 限流 | 超过每分钟请求数返回 429；超过每日 token 配额返回 429 |
| 统计 | 每次请求的 token 用量、耗时、成本可查询且与实际一致 |
| 回退 | 主后端停止时，请求自动回退到备用后端并成功返回 |
| 流式 | 流式响应经网关透传正常，首 token 延迟增加 < 50ms |

## 前置依赖

- L0 引擎提供 OpenAI 兼容 API（作为后端之一）；L1 也可独立接 Ollama / 云端 API 开发

## 层间契约（串联要求）

- 端口 `8100`；提供 `GET /healthz`、`GET /v1/models`、`POST /v1/chat/completions`
- 管理 API：`/admin/keys`、`/admin/usage`、`/admin/costs`、`/admin/backends`
- 上层统一用 `AICODING_GATEWAY_URL` + `AICODING_GATEWAY_KEY` 接入
- 透传/生成 `X-Trace-Id`，事件写入 `$AICODING_TRACE_DIR`
- 完整契约见 `docs/integration.md`

## 交付物

- `L1-model-gateway/` 可运行代码 + 配置示例
- 管理 API（Key 管理、用量与成本查询）
- `L1-model-gateway/docs/` 设计文档与 benchmark（网关引入的延迟开销）
