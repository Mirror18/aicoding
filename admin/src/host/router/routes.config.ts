export const RouteNames = {
  // 全局概览与目录中心
  ROOT: "root",
  SERVICE_DIRECTORY: "service-directory",
  TRACES: "traces",
  OPERATIONS: "operations",
  SETTINGS: "settings",

  // 业务工作台（前台功能区）
  WORKSPACE_ROOT: "workspace-root",
  WORKSPACE_RAG: "workspace-rag",
  WORKSPACE_RESEARCH: "workspace-research",
  WORKSPACE_CODING: "workspace-coding",
  WORKSPACE_PLAYGROUND: "workspace-playground",

  // 系统管控中心（后台管理区）
  CONSOLE_L0: "console-l0",
  CONSOLE_L1: "console-l1",
  CONSOLE_L2: "console-l2",
  CONSOLE_L3: "console-l3",
  CONSOLE_L4: "console-l4",
  CONSOLE_L5: "console-l5",
} as const;

export type RouteName = (typeof RouteNames)[keyof typeof RouteNames];
