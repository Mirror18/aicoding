# Progress Log

## Session: 2026-12-29

### Current Status
- **Phase:** 5 - Delivery (complete)
- **Started:** 2026-12-29

### Actions Taken
- 完成 Nacos 配置中心真实接入（Python v3 client + Java nacos-config）、PG 单入口迁移（db-migrate.sh 含 Nacos schema）、Redis 密码/volatile-ttl、auth redis 依赖。
- 完成指标闭环：micrometer-registry-prometheus + common 自动配置（Servlet 条件）+ Python L0–L5 /metrics + Prometheus file_sd targets + 中间件 exporters + Grafana 2 dashboards。
- 完成日志闭环：Loki 自定义配置（7d retention）+ Promtail docker_sd（容器 stdout）+ 文件双采集 + JSON label（service/layer/level）。
- 完成 SeaweedFS S3 鉴权（-s3.config）与 compose env 名对齐；RabbitMQ 收口（L3 删只发不绑事件、失败不重入、L3/L4 后台重试建连、清理死配置）。
- 完成编排脚本：infra-up.sh（compose/local/minimal）、dev-up.sh、gen-prometheus-targets.sh、smoke-infra.sh、nacos-deregister.sh、pg-backup.sh；compose-up.sh 分阶段 + 健康等待 + Nacos 注册 + smoke-infra 门禁。
- 文档更新：设计文档 §8 实施结果、旧计划状态更正、README/integration/testing/api-conventions。

### Test Results
| Test | Expected | Actual | Status |
|------|----------|--------|--------|
| `./scripts/compose-up.sh` | 全栈启动 + smoke-infra 全绿 | smoke-infra compose PASS=33 FAIL=0 | pass |
| `./scripts/smoke-platform.sh` (compose) | 登录→审计→Trace→Storage 闭环 | 通过 | pass |
| `./scripts/dev-up.sh` + `smoke-infra local` | 中间件 Docker + 应用本地进程同路径可用 | smoke-infra local PASS=33 FAIL=0（Prometheus 15/15 up） | pass |
| `./scripts/smoke-platform.sh` (local) | 同上 | 通过 | pass |
| `mvn -f platform-services/pom.xml test` | 通过 | 通过 | pass |
| L0/L1/L2/L3/L4/L5 pytest | 通过 | 57/95/171/221/104/97 全通过 | pass |
| `admin npm run test && build` | 通过 | 20 tests + 架构校验通过 | pass |
| `python3 scripts/check-api-contracts.py` | 通过 | 通过（7 份 OpenAPI） | pass |
| `./scripts/pg-backup.sh` | 生成 dump | 生成 136K dump | pass |

### Errors
| Error | Resolution |
|-------|------------|
| Nacos dataId 不匹配（l3-workflow.yaml 不存在） | 服务名→dataId 映射 + Java import 改用 gateway/auth/trace/storage/audit.yaml |
| BeanDefinitionOverrideException requestContextFilter | 公共 RequestContextFilter bean 改名 |
| common 编译缺 micrometer-core | common pom 补依赖 |
| smoke-infra trace 插入无效 | docker exec 补 `-i` |
| dev-local Nacos 实例 unhealthy | 应用绑 0.0.0.0 + 注册桥接网关 IP + admin DELETE 清理旧实例 |
| dev-local Prometheus 抓不到宿主进程 | 同上 + host.docker.internal targets + 网关 18088 + gen 脚本适配 |
| smoke-platform 不适应网关包络/新表结构 | 脚本解包 data、更新 traces.spans 列 |
