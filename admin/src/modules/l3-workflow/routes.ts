import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Runs.vue") },
  { path: "workflows", component: () => import("./views/Workflows.vue") },
  { path: "approvals", component: () => import("./views/Approvals.vue") },
  { path: "schedules", component: () => import("./views/Schedules.vue") },
];

export default routes;
