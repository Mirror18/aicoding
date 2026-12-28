import type { RouteRecordRaw } from "vue-router";
import { RouteNames } from "@/shared/router/routes.config";

/** auth 微模块路由：登录与注册（全屏独立布局，不经 host 侧栏壳）。 */
const authRoutes: RouteRecordRaw[] = [
  {
    path: "login",
    name: RouteNames.LOGIN,
    component: () => import("./views/LoginView.vue"),
    meta: { title: "登录" },
  },
  {
    path: "register",
    name: RouteNames.REGISTER,
    component: () => import("./views/RegisterView.vue"),
    meta: { title: "注册" },
  },
];

export default authRoutes;
