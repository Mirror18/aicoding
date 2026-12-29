# Task Plan: 前端体验治理审计与门禁建设（UX Governance Audit）

## Goal
在 MCA-Vue3 工程规范之上补齐前端「体验线」：产出可复跑的体验审计标准与脚本，
并处理 P0/P1 问题（设计 token 收敛、状态完备性、ErrorBoundary、可访问性、性能门禁），
使 `npm run audit:ux` 成为可阻断的质量门禁。

## Plan Doc
`docs/frontend/ux-governance-audit.md`

## Next Step
全部阶段完成；交付结论见 `docs/frontend/ux-governance-audit.md` 与 `reports/frontend-ux-audit.json`。

## Current Phase
Phase 5（complete）

## Phases

### Phase 1: 审计标准与脚本
- [x] 新增 `admin/scripts/audit-ux.mjs`（七维扫描 + 评分 + 门禁 + 写回文档快照）
- [x] 新增 `docs/frontend/ux-governance-audit.md`（标准 + 自动快照区）
- [x] package.json 接入 `audit:ux` / `audit:ux:check`
- **Status:** complete

### Phase 2: 设计系统 token 化
- [x] style.css 扩展字号/圆角/层级/动效/语义色 token
- [x] tailwind.config.js 映射 token
- [x] 清理任意值字号/色值/硬编码十六进制色
- **Status:** complete

### Phase 3: 状态完备性与错误边界
- [x] 新增 `AppErrorBoundary.vue` 并包裹路由视图
- [x] 补齐缺失的加载/空/错误态（排除静态页）
- **Status:** complete

### Phase 4: 可访问性（A11y）
- [x] 新增 `useFocusTrap` 并接入 PModal / PDrawer（role/aria-modal/ESC/焦点还原）
- [x] PTable/PEmpty/图表语义化；App 跳过导航 + aria-current + 侧栏 aria-label
- [x] reduced-motion 支持
- **Status:** complete

### Phase 5: 性能门禁与验证
- [x] 审计脚本纳入 bundle 预算检查
- [x] 运行 vue-tsc / 单测 / check:arch / build / audit:ux:check
- [x] 更新 README / docs 索引
- **Status:** complete

## Decisions Made
| Decision | Rationale |
|----------|-----------|
| 标准文档 + 自动快照区（marker 区间） | 标准稳定可评审，数据随代码自动刷新不腐化 |
| 门禁只阻断 P0/P1 可判定项 | 避免主观视觉项阻断构建，尺寸类先做信息项 |
| 静态页/表单页不要求空态 | 审计口径区分「数据视图」与「静态/表单页」 |
