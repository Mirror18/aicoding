# Task Plan: 中间件与基础设施收口实施

## Goal
按 `docs/plans/2026-12-29-中间件与基础设施收口设计.md` 落地：Nacos 配置中心真实可用、指标闭环、日志闭环、Rabbit/Seaweed/Redis/PG 配置安全对齐，并提供可执行的功能级验收 `scripts/smoke-infra.sh`。

## Next Step
已完成全部阶段；交付结果见 `docs/plans/2026-12-29-中间件与基础设施收口设计.md §8`。

## Current Phase
Phase 5（complete）

## Phases

### Phase 1: Nacos / PG / Redis 收口
- [x] Python `platform_bridge/nacos_config.py` 改 v3 API + scheme + token 缓存 + 占位符解析 + 缓存
- [x] `deploy/nacos/import.sh` 修复缩进写入 + 支持 group 参数；新增 local group 配置
- [x] Java 5 服务接入 nacos-config（spring.config.import），移除 Dockerfile 业务 ENV
- [x] PG 单入口迁移：db-migrate.sh 幂等 bootstrap + nacos schema；移除重复 Flyway 路径
- [x] Redis 密码/maxmemory/volatile-ttl + auth redis depend_on
- **Status:** complete

### Phase 2: 指标与日志闭环
- [x] Java 加 micrometer-registry-prometheus；common 改自动配置（servlet 条件）+ Micrometer 指标，移除 JSON metrics controller 与 OutboxDispatcher
- [x] Python L0–L5 加 prometheus_client `/metrics`
- [x] Prometheus targets 全量（平台 Java + L0–L5 + rabbitmq + exporters）与 Grafana dashboard provisioning
- [x] Loki 自定义配置 + Promtail docker_sd（容器 stdout）+ 本地文件双采集 + JSON label 解析
- **Status:** complete

### Phase 3: RabbitMQ / SeaweedFS 收口
- [x] SeaweedFS S3 鉴权配置 + compose env 名对齐
- [x] RabbitMQ：L3 事件收口、失败处理、L3/L4 启动韧性、清理 l2 死 env 与 Nacos 死段
- **Status:** complete

### Phase 4: 编排脚本与功能级验收
- [x] infra-up.sh 全量中间件 + db-migrate；compose-up.sh 去重 + 等待健康 + Nacos 注册 + smoke-infra；compose-down 注销
- [x] dev-up.sh（dev-local）+ Nacos local group 注册；up.sh 支持 dev-local/standalone 双模式
- [x] `scripts/smoke-infra.sh` 功能级七项断言并纳入 compose-up / test-all 可选门禁
- [x] pg-backup.sh、nacos-deregister.sh、gen-prometheus-targets.sh
- **Status:** complete

### Phase 5: 验证与文档
- [x] compose-up 全链路实测 + smoke-infra compose 33/33；dev-up + smoke-infra local 33/33；smoke-platform 双形态通过
- [x] mvn test、L0–L5 pytest、admin tests/build、check-api-contracts.py 全通过
- [x] 文档状态更新（设计文档 §8、旧计划偏差、integration/testing/README/api-conventions）
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Nacos config group：compose=`aicoding`，dev-local=`aicoding-local`（同一 configs.yml 经 import.sh 变换生成） | 单一真相源、端点按运行形态区分 |
| 服务名→dataId 映射在客户端实现（gateway/auth/trace/storage/audit/l1..l5） | 不改既有 dataId 清单与契约门禁 |
| 密钥走运行时 env，Nacos 内 `${VAR:default}` 由客户端解析 | 避免明文密钥进配置中心 |
| Java common 改 Spring Boot 自动配置（Servlet 条件）；RequestContextFilter bean 改名 `aicodingRequestContextFilter` | 修复 common 包未被扫描；避免与 Spring Boot 默认 bean 名冲突 |
| 删除 OutboxDispatcher / PlatformMetricsController / IdempotencyFilter | 无消费/生产端的死代码，避免 silent PUBLISHED 与假指标 |
| L3 领域事件发布删除（只发不绑） | 满足「不允许只发不绑」；L4 事件保留真实跨节点消费 |
| SeaweedFS S3 用 `-s3.config` 静态凭据文件 | 实测匿名 ListBucket 由 200 → 403 |
| Nacos Python 注册：`ephemeral=false` + 注册前清理旧实例 + 桥接网关 IP（dev-local 172.25.0.1） | Nacos 3 HTTP beat 501 不可用；避免残留实例/健康检查不可达 |
| dev-local 网关端口 18088 | 与 admin 默认 VITE_GATEWAY_URL 一致，且本机 8088 已被占用 |
| L3 幂等 Redis 缓存本轮不做（文档标注） | 设计允许二选一，控制改动面 |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| Nacos 拉取 `l3-workflow.yaml` 20004 resource not found | 加服务名→dataId 映射，Java import 改 `gateway/auth/trace/storage/audit.yaml` |
| Java 启动 `BeanDefinitionOverrideException: requestContextFilter` | 公共 Filter bean 改名 `aicodingRequestContextFilter` |
| common 模块缺 micrometer-core 编译失败 | `common/pom.xml` 补 `io.micrometer:micrometer-core` |
| smoke-infra trace 插入未生效 | heredoc 的 `docker exec` 缺 `-i`，补上 |
| smoke-infra 队列解析为空 | Python f-string 转义错误，改普通拼接 |
| dev-local Nacos 实例 healthy=false | Nacos 容器健康检查连 127.0.0.1 失败；应用监听 0.0.0.0 + 注册宿主机桥接网关 IP + admin 接口清理旧实例 |
| dev-local Prometheus 抓不到宿主进程 | Python 层/ops 绑 127.0.0.1；dev-local 改绑 0.0.0.0，targets 用 host.docker.internal，网关端口 18088 |
| smoke-platform KeyError access_token / 旧 traces.spans.attrs 列 / 扁平字段 | 脚本适配网关统一包络 `data` 与规范化后的 `traces.spans` 列 |
| up.sh set -u 下 AICODING_TRACE_BACKEND 未定义 | env 文件写出时用 `${AICODING_TRACE_BACKEND:-}` |
