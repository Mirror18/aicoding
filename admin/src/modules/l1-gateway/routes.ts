import type { RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [
  { path: "", component: () => import("./views/Overview.vue") },
  { path: "channels", component: () => import("./views/Channels.vue") },
  { path: "keys", component: () => import("./views/Keys.vue") },
  { path: "usage", component: () => import("./views/Usage.vue") },
];

export default routes;
