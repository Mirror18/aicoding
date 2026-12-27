/** L5 API 层（基础设施与适配器层）。 */
import { createModuleApi } from "@/shared/api/createModuleApi";
import { errorMessage } from "@/shared/api/client";

const api = createModuleApi("l5");

export const l5Api = {
  listReports: () => api.get("/reports").catch(() => ({ reports: [] })),
  getReport: (id: string) => api.get(id === "latest" ? "/reports/latest" : `/reports/${encodeURIComponent(id)}`),
  getBaseline: () => api.get("/baseline"),
  diffBaseline: (current: string) => api.get("/baseline/diff", { current }),
  promoteBaseline: (report: string) => api.post("/baseline/promote", { report }),
  errorMessage,
};
