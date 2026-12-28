# 错误码表（api-error-codes）

> 规范定义见 [`api-conventions.md`](api-conventions.md) §3 · 状态：定稿骨架，实施时由各服务常量同步生成。
> 所有错误响应同时包含整数 `code` 与 `error.code` 字符串；`code` 段按 HTTP 状态码划分。

| HTTP | `code` 整数 | `error.type` | `error.code` | 语义 |
|---|---:|---|---|---|
| 400 | 40000 | `invalid_request_error` | `INVALID_ARGUMENT` | 通用参数校验失败 |
| 400 | 40001 | `invalid_request_error` | `MALFORMED_JSON` | JSON 解析失败 |
| 400 | 40002 | `invalid_request_error` | `INVALID_ENUM` | 枚举值非法 |
| 400 | 40003 | `invalid_request_error` | `OUT_OF_RANGE` | 数值越界 |
| 400 | 40004 | `invalid_request_error` | `MISSING_FIELD` | 必填字段缺失 |
| 400 | 40005 | `invalid_request_error` | `INVALID_FILE_PATH` | 文件路径越界/非法 |
| 400 | 40006 | `invalid_request_error` | `WORKDIR_NOT_FOUND` | 工作目录不存在 |
| 401 | 40100 | `authentication_error` | `UNAUTHENTICATED` | 未认证 |
| 401 | 40101 | `authentication_error` | `INVALID_TOKEN` | Token 无效 |
| 401 | 40102 | `authentication_error` | `TOKEN_EXPIRED` | Token 过期 |
| 401 | 40103 | `authentication_error` | `INVALID_API_KEY` | API Key 无效或已吊销 |
| 401 | 40104 | `authentication_error` | `INVALID_CREDENTIALS` | 用户名/密码错误 |
| 401 | 40105 | `authentication_error` | `INVALID_REFRESH_TOKEN` | 刷新令牌无效 |
| 403 | 40300 | `authorization_error` | `PERMISSION_DENIED` | 无权限 |
| 403 | 40301 | `authorization_error` | `ADMIN_REQUIRED` | 需要 admin 角色 |
| 403 | 40302 | `authorization_error` | `TENANT_MISMATCH` | 对象级租户不匹配（BOLA 防护） |
| 404 | 40400 | `not_found` | `NOT_FOUND` | 通用资源不存在 |
| 404 | 40401 | `not_found` | `USER_NOT_FOUND` | 用户不存在 |
| 404 | 40402 | `not_found` | `SPACE_NOT_FOUND` | 知识空间不存在 |
| 404 | 40403 | `not_found` | `RUN_NOT_FOUND` | 运行记录不存在 |
| 404 | 40404 | `not_found` | `OBJECT_NOT_FOUND` | 存储对象不存在 |
| 404 | 40405 | `not_found` | `THREAD_NOT_FOUND` | RAG 会话线程不存在 |
| 409 | 40900 | `conflict` | `CONFLICT` | 通用冲突 |
| 409 | 40901 | `conflict` | `USERNAME_EXISTS` | 用户名已被占用 |
| 409 | 40902 | `conflict` | `INVALID_STATE_TRANSITION` | 非法状态迁移 |
| 409 | 40903 | `conflict` | `IDEMPOTENCY_CONFLICT` | 幂等键复用但参数不同 |
| 412 | 41200 | `precondition_error` | `PRECONDITION_FAILED` | ETag/If-Match 乐观锁失败 |
| 413 | 41300 | `invalid_request_error` | `PAYLOAD_TOO_LARGE` | 请求体/文件超限 |
| 415 | 41500 | `invalid_request_error` | `UNSUPPORTED_MEDIA_TYPE` | Content-Type 不支持 |
| 422 | 42200 | `invalid_request_error` | `UNPROCESSABLE_ENTITY` | 语义校验失败 |
| 429 | 42900 | `rate_limit_error` | `RATE_LIMITED` | 请求频率超限，带 `Retry-After` |
| 429 | 42901 | `rate_limit_error` | `QUOTA_EXCEEDED` | 每日 token/成本配额超限 |
| 500 | 50000 | `internal_error` | `INTERNAL_ERROR` | 未预期服务端错误 |
| 502 | 50200 | `upstream_error` | `UPSTREAM_UNAVAILABLE` | 下游不可用 |
| 502 | 50201 | `upstream_error` | `BAD_GATEWAY` | 网关上游错误 |
| 503 | 50300 | `unavailable_error` | `SERVICE_UNAVAILABLE` | 服务未就绪 |
| 504 | 50400 | `upstream_error` | `UPSTREAM_TIMEOUT` | 下游超时 |

## 维护规则

- 新增错误码必须在本表登记，代码侧以常量引用，禁止魔法数字。
- 同一语义在所有服务使用同一 `(code, error.code)` 对；跨层映射上游错误时保持原语义码（如 L1 401 → 40103 `INVALID_API_KEY`）。
- `message` 文案固定且可操作；动态参数放 `error.details`，禁止拼接进 `message`。
