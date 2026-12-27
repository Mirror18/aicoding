import type { RouteRecordRaw } from "vue-router";
import { RouteNames } from "@/shared/router/routes.config";

const workspaceRoutes: RouteRecordRaw[] = [
  {
    path: "rag",
    name: RouteNames.WORKSPACE_RAG,
    component: () => import("./views/RagChatView.vue"),
    meta: { title: "多空间 RAG 智能问答" },
  },
  {
    path: "research",
    name: RouteNames.WORKSPACE_RESEARCH,
    component: () => import("./views/ResearchLabView.vue"),
    meta: { title: "Deep Research 深度研究室" },
  },
  {
    path: "coding",
    name: RouteNames.WORKSPACE_CODING,
    component: () => import("./views/CodingStudioView.vue"),
    meta: { title: "Coding Agent 智能编程工作台" },
  },
  {
    path: "playground",
    name: RouteNames.WORKSPACE_PLAYGROUND,
    component: () => import("./views/PlaygroundView.vue"),
    meta: { title: "模型调试游乐场" },
  },
];

export default workspaceRoutes;
