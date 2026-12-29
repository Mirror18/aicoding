# Findings

- 架构线已达标：`check-architecture.mjs` 0 违规；能力清单/契约/E2E 已有。
- 现状基线（2026-12-29）：
  - 47 个 .vue 文件含 `text-[Npx]` 任意值字号（118×11px、51×10px、4×12px、3×9px、1×13px）。
  - 8 处 .vue 内硬编码十六进制色（TraceWaterfall 6 个 layer 色、RagChatView 1、App.vue 1）。
  - 385 处裸 px 文本（含布局尺寸/图表几何/列宽配置，需分类，不作为硬阻断）。
  - 无全局 ErrorBoundary（`onErrorCaptured` 0 处）。
  - PModal 无 role/aria-modal/ESC/焦点管理；PDrawer 有 ESC 无 role/aria/焦点陷阱；PTable 无 caption/scope；图表 SVG 无 aria 语义。
  - discover 的空态/加载态启发式过粗（漏 `gh-empty`），存在误报（Research/Coding 经 TaskResultCard 已有）。
  - 无性能预算/体积门禁；长列表无虚拟滚动（P2）。
- 设计口径：门禁阻断 = 硬编码色 + 任意值字号/色值 + 架构违规 + bundle 预算；布局尺寸与虚拟滚动记信息项/后续阶段。
