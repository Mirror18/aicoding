import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Spaces.vue") },
  { path: "rag", component: () => import("./views/RagInspector.vue") },
  { path: "tasks", component: () => import("./views/Tasks.vue") },
];

export default routes;
