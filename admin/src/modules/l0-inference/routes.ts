import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Overview.vue") },
  { path: "playground", component: () => import("./views/Playground.vue") },
];

export default routes;
