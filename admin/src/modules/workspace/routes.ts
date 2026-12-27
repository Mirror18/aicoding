import type { RouteRecordRaw } from "vue-router";

const workspaceRoutes: RouteRecordRaw[] = [
  {
    path: "rag",
    component: () => import("./views/RagChatView.vue"),
    meta: { title: "多空间 RAG 智能问答" },
  },
  {
    path: "research",
    component: () => import("./views/ResearchLabView.vue"),
    meta: { title: "Deep Research 深度研究室" },
  },
  {
    path: "coding",
    component: () => import("./views/CodingStudioView.vue"),
    meta: { title: "Coding Agent 智能编程工作台" },
  },
  {
    path: "playground",
    component: () => import("./views/PlaygroundView.vue"),
    meta: { title: "模型调试游乐场" },
  },
];

export default workspaceRoutes;
