# Task Plan: 中间件与基础设施收口实施

## Goal
按 `docs/plans/2026-12-29-中间件与基础设施收口设计.md` 落地：Nacos 配置中心真实可用、指标闭环、日志闭环、Rabbit/Seaweed/Redis/PG 配置安全对齐，并提供可执行的功能级验收 `scripts/smoke-infra.sh`。

## Next Step
开始 Phase 1：Nacos 配置客户端与 Java nacos-config 接入、PG 单入口迁移、Redis 安全配置。

## Current Phase
Phase 1

## Phases

### Phase 1: Nacos / PG / Redis 收口
- [ ] Python `platform_bridge/nacos_config.py` 改 v3 API + scheme + token 缓存 + 占位符解析 + 缓存
- [ ] `deploy/nacos/import.sh` 修复缩进写入 + 支持 group 参数；新增 local group 配置
- [ ] Java 5 服务接入 nacos-config（spring.config.import），移除 Dockerfile 业务 ENV
- [ ] PG 单入口迁移：db-migrate.sh 幂等 bootstrap + nacos schema；移除重复 Flyway 路径
- [ ] Redis 密码/maxmemory/volatile-ttl + auth redis depend_on
- **Status:** in_progress

### Phase 2: 指标与日志闭环
- [ ] Java 加 micrometer-registry-prometheus；common 改自动配置（servlet 条件）+ Micrometer 指标，移除 JSON metrics controller 与 OutboxDispatcher
- [ ] Python L0–L5 加 prometheus_client `/metrics`
- [ ] Prometheus targets 全量（平台 Java + L0–L5 + rabbitmq）与 Grafana dashboard provisioning
- [ ] Loki 自定义配置 + Promtail docker_sd（容器 stdout）+ 本地文件双采集 + JSON label 解析
- **Status:** pending

### Phase 3: RabbitMQ / SeaweedFS 收口
- [ ] SeaweedFS S3 鉴权配置 + compose env 名对齐
- [ ] RabbitMQ：L3 事件收口、DLX/失败处理、L3/L4 启动韧性、清理 l2 死 env
- **Status:** pending

### Phase 4: 编排脚本与功能级验收
- [ ] infra-up.sh 全量中间件 + db-migrate；compose-up.sh 去重 + 等待健康 + Nacos 注册；compose-down 注销
- [ ] dev-up.sh（dev-local）+ Nacos local group 注册；up.sh 收口为 standalone
- [ ] `scripts/smoke-infra.sh` 功能级七项断言并纳入 test-all.sh
- [ ] pg-backup.sh 等运维脚本
- **Status:** pending

### Phase 5: 验证与文档
- [ ] 重建/重启 compose 栈并跑通 smoke-infra / smoke-platform 相关链路
- [ ] mvn test、pytest 关键用例、check-api-contracts.py
- [ ] 文档状态更新（设计文档、旧计划偏差、integration.md）
- **Status:** pending

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Nacos config group：compose=`aicoding`，dev-local=`aicoding-local` | 单一真相源、端点按运行形态区分 |
| 密钥走运行时 env，Nacos 内 `${VAR:default}` 由客户端解析 | 避免明文密钥进配置中心 |
| Java common 改 Spring Boot 自动配置（servlet 条件） | 修复未被组件扫描导致的指标/上下文失效 |
| OutboxDispatcher 删除（无生产者/无 Publisher） | 避免 silent PUBLISHED 假投递 |
| L3 领域事件：补真实消费失败处理并收敛；不保留只发不绑 | 消除 unroutable |
| L3 幂等 Redis 缓存 | 本轮标注未实施（设计允许二选一） |

## Errors Encountered
| Error | Resolution |
|-------|------------|
