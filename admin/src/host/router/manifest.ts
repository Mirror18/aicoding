import type { RouteLocationNormalizedLoaded } from "vue-router";
import { RouteNames } from "./routes.config";

export type ModuleCategory = "workspace" | "console" | "observability";

export interface ModuleManifest {
  id: string;
  category: ModuleCategory;
  title: string;
  subtitle: string;
  routeName: string;
  path: string;
  icon: string;
  badge?: string;
  endpointKey?: string;
  /** 需要任一角色才可见；缺省=所有登录用户可见。 */
  roles?: string[];
}

export const CATEGORY_META: Record<ModuleCategory, { label: string; icon: string; prefix: string }> = {
  workspace: { label: "AI 业务工作台", icon: "zap", prefix: "/workspace" },
  console: { label: "系统管控治理中心", icon: "tools", prefix: "/l" },
  observability: { label: "全局观测与运维", icon: "activity", prefix: "" },
};

export const MODULE_MANIFESTS: ModuleManifest[] = [
  // 🚀 前台业务工作台 (Workspace)
  {
    id: "rag",
    category: "workspace",
    title: "多空间 RAG 智能问答",
    subtitle: "知识空间联合召回、混合检索、多轮 Thread 对话与反幻觉证据溯源抽屉",
    routeName: RouteNames.WORKSPACE_RAG,
    path: "/workspace/rag",
    icon: "comment-discussion",
    badge: "对话",
  },
  {
    id: "research",
    category: "workspace",
    title: "Deep Research 深度研究室",
    subtitle: "递归子问题树分解、自适应联网抓取与结构化长篇 Markdown 报告排版",
    routeName: RouteNames.WORKSPACE_RESEARCH,
    path: "/workspace/research",
    icon: "search",
    badge: "深度",
  },
  {
    id: "coding",
    category: "workspace",
    title: "Coding Agent 智能编程工作台",
    subtitle: "多代码仓关联、上下文定位、Unified Diff 审查与沙箱自动化审批流",
    routeName: RouteNames.WORKSPACE_CODING,
    path: "/workspace/coding",
    icon: "code",
    badge: "审批",
  },
  {
    id: "playground",
    category: "workspace",
    title: "统一模型调试游乐场",
    subtitle: "直连 L0 引擎或 L1 网关，支持多模型热切换、思考链折叠与 TPS 监视",
    routeName: RouteNames.WORKSPACE_PLAYGROUND,
    path: "/workspace/playground",
    icon: "play",
    badge: "直连",
  },

  // 🛠️ 后台系统管控中心 (Console)
  {
    id: "l4",
    category: "console",
    title: "L4 知识与应用管理",
    subtitle: "空间资产列表、目录挂载、文档分块入库、检索切块调试台与任务审计",
    routeName: RouteNames.CONSOLE_L4,
    path: "/l4",
    icon: "database",
    endpointKey: "l4",
  },
  {
    id: "l3",
    category: "console",
    title: "L3 工作流编排中心",
    subtitle: "工作流 DAG 画布、审批 Inbox、断点续跑与 Cron 调度控制",
    routeName: RouteNames.CONSOLE_L3,
    path: "/l3",
    icon: "git-merge",
    endpointKey: "l3",
  },
  {
    id: "l2",
    category: "console",
    title: "L2 智能体运行时",
    subtitle: "Agent Run 发起、执行轨迹 Inspector 监视器与 MCP 工具探针",
    routeName: RouteNames.CONSOLE_L2,
    path: "/l2",
    icon: "cpu",
    endpointKey: "l2",
  },
  {
    id: "l1",
    category: "console",
    title: "L1 模型网关路由",
    subtitle: "渠道后端管理与连通性测试、API Key 资产与限流配额、多维用量成本报表",
    routeName: RouteNames.CONSOLE_L1,
    path: "/l1",
    icon: "server",
    endpointKey: "l1",
  },
  {
    id: "l0",
    category: "console",
    title: "L0 推理引擎底座",
    subtitle: "分页 KV Cache 水位监视、Continuous Batching 调度队列与吞吐测速",
    routeName: RouteNames.CONSOLE_L0,
    path: "/l0",
    icon: "zap",
    endpointKey: "l0",
  },
  {
    id: "l5",
    category: "console",
    title: "L5 评测质量飞轮",
    subtitle: "多维雷达图、用例通过率、Badcase 归因分析与基线比对",
    routeName: RouteNames.CONSOLE_L5,
    path: "/l5",
    icon: "graph",
    endpointKey: "l5",
  },

  // 🌐 全局观测与运维
  {
    id: "topology",
    category: "observability",
    title: "全景微服务拓扑",
    subtitle: "L0-L5 全栈服务调用拓扑图与心跳健康状态矩阵",
    routeName: RouteNames.ROOT,
    path: "/",
    icon: "layers",
  },
  {
    id: "directory",
    category: "observability",
    title: "服务与功能导航目录",
    subtitle: "功能工作区与后台管控中心全景矩阵列表与一键直达",
    routeName: RouteNames.SERVICE_DIRECTORY,
    path: "/directory",
    icon: "apps",
  },
  {
    id: "traces",
    category: "observability",
    title: "全链路分布式 Trace",
    subtitle: "PG traces 直写、跨层 Span 调用树、瀑布图与 JSON 导出",
    routeName: RouteNames.TRACES,
    path: "/traces",
    icon: "activity",
    roles: ["admin", "operator"],
  },
  {
    id: "users",
    category: "observability",
    title: "用户与角色管理",
    subtitle: "账号创建、角色分配、租户归属与启停控制（admin 专属）",
    routeName: RouteNames.USERS,
    path: "/users",
    icon: "people",
    roles: ["admin"],
    badge: "RBAC",
  },
  {
    id: "storage",
    category: "observability",
    title: "对象存储浏览器",
    subtitle: "SeaweedFS 文件上传下载、PG 元数据浏览与预签名链接",
    routeName: RouteNames.STORAGE,
    path: "/storage",
    icon: "file-directory",
    roles: ["admin", "operator"],
  },
  {
    id: "audit",
    category: "observability",
    title: "审计日志",
    subtitle: "登录与用户管理审计流、多维过滤、分页与 JSONL 导出",
    routeName: "AUDIT",
    path: "/audit",
    icon: "shield",
    roles: ["admin", "operator"],
  },
  {
    id: "ops",
    category: "observability",
    title: "全局运维与健康巡检",
    subtitle: "微服务健康巡检探针、日志追溯与一键重启代理",
    routeName: RouteNames.OPERATIONS,
    path: "/ops",
    icon: "terminal",
  },
  {
    id: "settings",
    category: "observability",
    title: "微服务端点与凭据配置",
    subtitle: "各层微服务直连 URL 与 Bearer Token 资产持久化配置",
    routeName: RouteNames.SETTINGS,
    path: "/settings",
    icon: "gear",
  },
];

export function getManifestByRoute(route: RouteLocationNormalizedLoaded): { section: string; title: string } {
  // 优先匹配已知清单
  const matched = MODULE_MANIFESTS.find((m) => {
    if (m.path === "/") return route.path === "/";
    return route.path === m.path || route.path.startsWith(`${m.path}/`);
  });

  if (matched) {
    return {
      section: CATEGORY_META[matched.category].label,
      title: matched.title,
    };
  }

  return {
    section: "控制台",
    title: (route.meta?.title as string) || "全景微服务拓扑",
  };
}

export function getCategoryNav(category: ModuleCategory): ModuleManifest[] {
  return MODULE_MANIFESTS.filter((m) => m.category === category);
}
