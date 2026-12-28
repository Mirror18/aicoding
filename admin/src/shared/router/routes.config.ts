/** 模块路由名常量（避免微模块依赖 host/router 目录）。 */
export const RouteNames = {
  ROOT: "root",
  SERVICE_DIRECTORY: "service-directory",
  TRACES: "traces",
  OPERATIONS: "operations",
  SETTINGS: "settings",

  USERS: "users",
  STORAGE: "storage",

  LOGIN: "login",
  REGISTER: "register",

  WORKSPACE_ROOT: "workspace-root",
  WORKSPACE_RAG: "workspace-rag",
  WORKSPACE_RESEARCH: "workspace-research",
  WORKSPACE_CODING: "workspace-coding",
  WORKSPACE_PLAYGROUND: "workspace-playground",

  CONSOLE_L0: "console-l0",
  CONSOLE_L1: "console-l1",
  CONSOLE_L2: "console-l2",
  CONSOLE_L3: "console-l3",
  CONSOLE_L4: "console-l4",
  CONSOLE_L5: "console-l5",
} as const;

export type RouteName = (typeof RouteNames)[keyof typeof RouteNames];
