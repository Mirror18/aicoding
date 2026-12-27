import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Debugger.vue") },
  { path: "runs", component: () => import("./views/Runs.vue") },
  { path: "mcp", component: () => import("./views/McpTools.vue") },
];

export default routes;
