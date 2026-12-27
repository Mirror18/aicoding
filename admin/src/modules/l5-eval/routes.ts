import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Radar.vue") },
  { path: "baseline", component: () => import("./views/Baseline.vue") },
];

export default routes;
