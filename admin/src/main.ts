import { createApp, type Component } from "vue";
import { createPinia } from "pinia";
import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import App from "./App.vue";
import "./style.css";
import { hostRouter } from "./host/router";

const standaloneLayer = (import.meta.env.VITE_STANDALONE_LAYER || "").toLowerCase();

const standaloneLoaders: Record<
  string,
  () => Promise<{ routes: RouteRecordRaw[]; consoleComponent: Component }>
> = {
  l0: async () => ({
    routes: (await import("./modules/l0-inference/routes")).default,
    consoleComponent: (await import("./modules/l0-inference/Console.vue")).default,
  }),
  l1: async () => ({
    routes: (await import("./modules/l1-gateway/routes")).default,
    consoleComponent: (await import("./modules/l1-gateway/Console.vue")).default,
  }),
  l2: async () => ({
    routes: (await import("./modules/l2-agent/routes")).default,
    consoleComponent: (await import("./modules/l2-agent/Console.vue")).default,
  }),
  l3: async () => ({
    routes: (await import("./modules/l3-workflow/routes")).default,
    consoleComponent: (await import("./modules/l3-workflow/Console.vue")).default,
  }),
  l4: async () => ({
    routes: (await import("./modules/l4-knowledge/routes")).default,
    consoleComponent: (await import("./modules/l4-knowledge/Console.vue")).default,
  }),
  l5: async () => ({
    routes: (await import("./modules/l5-eval/routes")).default,
    consoleComponent: (await import("./modules/l5-eval/Console.vue")).default,
  }),
};

async function bootstrap() {
  const app = createApp(App);
  app.use(createPinia());

  if (standaloneLayer && standaloneLoaders[standaloneLayer]) {
    const mod = await standaloneLoaders[standaloneLayer]();
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        {
          path: "/",
          component: mod.consoleComponent,
          children: mod.routes,
        },
        { path: "/:pathMatch(.*)*", redirect: "/" },
      ],
    });
    app.use(router);
    app.mount("#app");
    return;
  }

  app.use(hostRouter);
  app.mount("#app");
}

void bootstrap();
