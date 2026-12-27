import { createRouter, createWebHistory } from "vue-router";
import workspaceRoutes from "@/modules/workspace/routes";
import l0Routes from "@/modules/l0-inference/routes";
import l1Routes from "@/modules/l1-gateway/routes";
import l2Routes from "@/modules/l2-agent/routes";
import l3Routes from "@/modules/l3-workflow/routes";
import l4Routes from "@/modules/l4-knowledge/routes";
import l5Routes from "@/modules/l5-eval/routes";

export const hostRouter = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: "/",
      component: () => import("../views/TopologyView.vue"),
      meta: { title: "全景微服务拓扑" },
    },
    {
      path: "/workspace",
      component: () => import("@/modules/workspace/WorkspaceConsole.vue"),
      children: [
        { path: "", redirect: "/workspace/rag" },
        ...workspaceRoutes,
      ],
      meta: { title: "AI 业务工作台" },
    },
    {
      path: "/traces",
      component: () => import("../views/TracesView.vue"),
      meta: { title: "全链路 Trace" },
    },
    {
      path: "/ops",
      component: () => import("../views/OperationsView.vue"),
      meta: { title: "全局运维控制台" },
    },
    {
      path: "/settings",
      component: () => import("../views/SettingsView.vue"),
      meta: { title: "端点与凭据" },
    },
    {
      path: "/l0",
      component: () => import("@/modules/l0-inference/Console.vue"),
      children: l0Routes,
      meta: { layer: "l0" },
    },
    {
      path: "/l1",
      component: () => import("@/modules/l1-gateway/Console.vue"),
      children: l1Routes,
      meta: { layer: "l1" },
    },
    {
      path: "/l2",
      component: () => import("@/modules/l2-agent/Console.vue"),
      children: l2Routes,
      meta: { layer: "l2" },
    },
    {
      path: "/l3",
      component: () => import("@/modules/l3-workflow/Console.vue"),
      children: l3Routes,
      meta: { layer: "l3" },
    },
    {
      path: "/l4",
      component: () => import("@/modules/l4-knowledge/Console.vue"),
      children: l4Routes,
      meta: { layer: "l4" },
    },
    {
      path: "/l5",
      component: () => import("@/modules/l5-eval/Console.vue"),
      children: l5Routes,
      meta: { layer: "l5" },
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
