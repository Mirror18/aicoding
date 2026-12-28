# Progress Log

## Session: 2026-12-29
- 调研当前运行态、脚本、前端能力清单与历史报告
- 输出方案：`docs/plans/2026-12-29-清空数据本地全栈前端驱动联调审计计划.md`
- 初始化本计划目录并激活

### Current Status
- **Phase:** 5 - Delivery（complete）

### Actions Taken
- 查看 docker-compose.infra/app、scripts/dev-up.sh、up.sh、smoke 系列、admin e2e、docs/api-inventory.md、docs/frontend 清单

### Test Results
（待执行）

### 执行记录（2026-12-29）
- Phase 0：down.sh + compose down -v + 清理遗留 aicoding* 卷/网络 + 清 .run（含 backups）/traces/reports。
- Phase 1：dev-up.sh（清空后首次运行）暴露并修复 B1（Nacos 空库无管理员）；smoke 门禁暴露 B2/B3/B4/B5/B6/B7；修复后 smoke-platform / smoke-infra local 43/43 / smoke.sh 通过。
- Phase 2：扩展 e2e + 新增 run-calls.mjs；91 次真实调用；清单端点 72/72 覆盖。
- Phase 3/4：审计发现 B8（gateway /userinfo stripPrefix）、B9（初始 Key 60rpm → L4 429）、B10（L4 rerank 索引）；全部修复并回归。
- Phase 5：e2e 34 页 0 阻断、run-calls 91/91、契约门禁、admin test/build/arch、L1/L3/L4/L5 pytest（96/221/104/97）、mvn test、三个 smoke 全绿。
- 交付：reports/local-fullstack-audit.md、reports/frontend-call-matrix.{json,md}、reports/frontend-issues.{json,md}。
