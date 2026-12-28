# Findings & Decisions

## Requirements
- 按 `docs/plans/2026-12-29-中间件与基础设施收口设计.md` 完成 P0/P1/P2 落地，并提供功能级验收。
- 用户环境约定：中间件 Docker 常驻；日常开发应用本地进程（dev-local）；compose 用于部署验收。

## Research Findings
- Nacos 3.3.1 已移除 v1 OpenAPI（`/nacos/v1/cs/configs` 404）；v3 client config 读取走 `/nacos/v3/client/cs/config`（实测 200）；v3 HTTP beat 端点 501（ephemeral 心跳不可用）。
- Java 服务原只用 nacos-discovery，无 nacos-config；`platform-common` 包未被组件扫描（metrics/filters 全失效）。
- `deploy/nacos/configs.yml` 经原 import.sh 写入时会保留块缩进（content 带前导 2 空格），已修 dedent。
- Promtail 3.0 支持 `docker_sd_configs`（config check 通过），可采集容器 stdout 并 JSON 解析 label。
- SeaweedFS `weed server` 支持 `-s3.config`；配置 identities 后匿名 ListBucket 变为 403。
- RabbitMQ 插件 `rabbitmq_prometheus` 已内置启用（15692）。
- 网关统一包络后 `smoke-platform.sh` 取的字段（access_token/items/span_count/key）都需从 `data` 解包；`traces.spans` 已无 `attrs` 列。
- dev-local 下 Nacos 容器对 persistent 实例做健康检查，注册 127.0.0.1 会 unhealthy；需应用绑 0.0.0.0 并注册宿主机桥接网关 IP（如 172.25.0.1）。
- 宿主 8088 被 SSH 转发占用，dev-local 网关改用 18088（与 admin 默认一致）。

## Technical Decisions
| Decision | Rationale |
|----------|-----------|
| Nacos 双 group：`aicoding`（compose）/`aicoding-local`（dev-local，同源变换） | 单一配置真相源 + 运行形态端点隔离 |
| 服务名→dataId 映射保留既有 dataId 清单 | 不破坏 docs/api-inventory 与契约门禁 |
| common 自动配置仅 Servlet 生效 | 避免 api-gateway(WebFlux) 加载 Servlet Filter |
| 删除 OutboxDispatcher/PlatformMetricsController/IdempotencyFilter | 无真实生产/消费端，避免假成功与 JSON 假指标 |
| L3 只发不绑事件删除 | 满足「不允许只发不绑」 |
| SeaweedFS 接 `-s3.config` | 修复匿名可读写 |
| dev-local 注册桥接网关 IP + admin DELETE 清理旧实例 | 解决 Nacos 健康检查与实例残留 |

## Issues Encountered
| Issue | Resolution |
|-------|------------|
| 见 task_plan.md「Errors Encountered」 | 已全部解决并回归验证 |

## Resources
- 设计/验收结果：`docs/plans/2026-12-29-中间件与基础设施收口设计.md` §8
- 验收脚本：`scripts/smoke-infra.sh`、`scripts/smoke-platform.sh`
