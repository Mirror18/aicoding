import { createRouter, createWebHistory } from "vue-router";
import { RouteNames } from "./routes.config";
import { loadAuth, hasAnyRole } from "@/shared/auth";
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
      path: "/login",
      name: "LOGIN",
      component: () => import("@/modules/auth/views/LoginView.vue"),
      meta: { title: "登录" },
    },
    {
      path: "/register",
      name: RouteNames.REGISTER,
      component: () => import("@/modules/auth/views/RegisterView.vue"),
      meta: { title: "注册" },
    },
    {
      path: "/",
      name: RouteNames.ROOT,
      component: () => import("../views/TopologyView.vue"),
      meta: { title: "全景微服务拓扑" },
    },
    {
      path: "/directory",
      name: RouteNames.SERVICE_DIRECTORY,
      component: () => import("../views/ServiceDirectoryView.vue"),
      meta: { title: "服务与功能目录" },
    },
    {
      path: "/workspace",
      name: RouteNames.WORKSPACE_ROOT,
      component: () => import("@/modules/workspace/WorkspaceConsole.vue"),
      children: [
        { path: "", redirect: "/workspace/rag" },
        ...workspaceRoutes,
      ],
      meta: { title: "AI 业务工作台" },
    },
    {
      path: "/users",
      name: RouteNames.USERS,
      component: () => import("../views/UsersView.vue"),
      meta: { title: "用户与角色管理", roles: ["admin"] },
    },
    {
      path: "/storage",
      name: RouteNames.STORAGE,
      component: () => import("../views/StorageView.vue"),
      meta: { title: "对象存储浏览器", roles: ["admin", "operator"] },
    },
    {
      path: "/audit",
      name: "AUDIT",
      component: () => import("../views/AuditView.vue"),
      meta: { title: "审计日志", roles: ["admin", "operator"] },
    },
    {
      path: "/traces",
      name: RouteNames.TRACES,
      component: () => import("../views/TracesView.vue"),
      meta: { title: "全链路 Trace", roles: ["admin", "operator"] },
    },
    {
      path: "/ops",
      name: RouteNames.OPERATIONS,
      component: () => import("../views/OperationsView.vue"),
      meta: { title: "全局运维控制台" },
    },
    {
      path: "/settings",
      name: RouteNames.SETTINGS,
      component: () => import("../views/SettingsView.vue"),
      meta: { title: "端点与凭据" },
    },
    {
      path: "/l0",
      name: RouteNames.CONSOLE_L0,
      component: () => import("@/modules/l0-inference/Console.vue"),
      children: l0Routes,
      meta: { layer: "l0" },
    },
    {
      path: "/l1",
      name: RouteNames.CONSOLE_L1,
      component: () => import("@/modules/l1-gateway/Console.vue"),
      children: l1Routes,
      meta: { layer: "l1" },
    },
    {
      path: "/l2",
      name: RouteNames.CONSOLE_L2,
      component: () => import("@/modules/l2-agent/Console.vue"),
      children: l2Routes,
      meta: { layer: "l2" },
    },
    {
      path: "/l3",
      name: RouteNames.CONSOLE_L3,
      component: () => import("@/modules/l3-workflow/Console.vue"),
      children: l3Routes,
      meta: { layer: "l3" },
    },
    {
      path: "/l4",
      name: RouteNames.CONSOLE_L4,
      component: () => import("@/modules/l4-knowledge/Console.vue"),
      children: l4Routes,
      meta: { layer: "l4" },
    },
    {
      path: "/l5",
      name: RouteNames.CONSOLE_L5,
      component: () => import("@/modules/l5-eval/Console.vue"),
      children: l5Routes,
      meta: { layer: "l5" },
    },
    { path: "/forbidden", name: "FORBIDDEN", component: () => import("../views/ForbiddenView.vue"), meta: { title: "无权访问" } },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

// 平台鉴权开启时（默认按 VITE_AUTH_ENABLED 控制），未登录重定向至登录页；
// 独立直连模式（VITE_STANDALONE_LAYER）不受影响。
if (import.meta.env.VITE_AUTH_ENABLED === "true") {
  hostRouter.beforeEach((to) => {
    if (to.path === "/login") return true;
    if (!loadAuth()) return { path: "/login", query: { redirect: to.fullPath } };
    // RBAC：路由 meta.roles 声明所需角色；不匹配则去 403 页。
    const required = (to.meta?.roles as string[] | undefined) || undefined;
    if (!hasAnyRole(required)) return { path: "/forbidden", query: { from: to.fullPath } };
    return true;
  });
}
