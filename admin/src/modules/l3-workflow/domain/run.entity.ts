/** L3 工作流领域层：纯 TypeScript，无 Vue / 网络依赖。 */

export type RunStatus =
  | "PENDING"
  | "RUNNING"
  | "SUSPENDED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface RunEntity {
  run_id: string;
  workflow_id: string;
  status: RunStatus;
  current_step?: string;
  trace_id?: string;
  created_at?: string;
  error?: string;
}

export interface StepEntity {
  step_id: string;
  step_type?: string;
  status: string;
  attempt?: number;
  started_at?: string;
  finished_at?: string;
  duration_ms?: number | null;
  output?: Record<string, unknown>;
  error?: string;
}

export interface DagNodeEntity {
  id: string;
  label: string;
  sub?: string;
  status: string;
}

export type InputParamType = "string" | "number" | "boolean" | "json";

export interface InputParamField {
  id: string;
  key: string;
  type: InputParamType;
  value: string;
}

export function runStatusTone(status: string): "success" | "danger" | "warning" | "info" | "neutral" {
  if (status === "COMPLETED") return "success";
  if (status === "FAILED") return "danger";
  if (status === "SUSPENDED") return "warning";
  if (status === "RUNNING") return "info";
  return "neutral";
}

export function stepStatusTone(status: string): "success" | "danger" | "warning" | "neutral" {
  if (status === "COMPLETED") return "success";
  if (status === "FAILED" || status === "REJECTED") return "danger";
  if (status === "WAITING_APPROVAL") return "warning";
  return "neutral";
}

/** 纯算法：由步骤执行记录与工作流规格计算 DAG 画布节点。 */
export function computeDagNodes(
  steps: StepEntity[],
  specSteps: Array<{ id: string; name?: string; type?: string }> = [],
): DagNodeEntity[] {
  const latestByStep: Record<string, StepEntity> = {};
  for (const s of steps || []) {
    const prev = latestByStep[s.step_id];
    if (!prev || Number(s.attempt) >= Number(prev.attempt)) latestByStep[s.step_id] = s;
  }
  if (specSteps.length) {
    return specSteps.map((s) => ({
      id: s.id,
      label: s.name || s.id,
      sub: s.type,
      status: latestByStep[s.id]?.status || "PENDING",
    }));
  }
  return Object.values(latestByStep).map((s) => ({
    id: s.step_id,
    label: s.step_id,
    sub: s.step_type,
    status: s.status,
  }));
}

/** 纯算法：从工作流定义文本中嗅探 `inputs.xxx` 模板引用，生成可视化入参字段。 */
export function detectInputFields(workflow: unknown): InputParamField[] {
  const content = JSON.stringify(workflow || {});
  const keys = new Set<string>();
  for (const m of content.matchAll(/inputs\.([a-zA-Z0-9_-]+)/g)) {
    if (m[1]) keys.add(m[1]);
  }
  if (!keys.size) {
    return [{ id: makeFieldId(), key: "message", type: "string", value: "Hello aicoding workflow" }];
  }
  return Array.from(keys).map((key) => ({
    id: makeFieldId(),
    key,
    type: "string" as const,
    value: "",
  }));
}

export function makeFieldId(): string {
  return `param_${Math.random().toString(36).slice(2, 8)}`;
}

/** 纯算法：将可视化字段集合序列化为领域入参对象。 */
export function serializeInputFields(fields: InputParamField[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const item of fields) {
    const key = item.key.trim();
    if (!key) continue;
    if (item.type === "number") result[key] = Number(item.value) || 0;
    else if (item.type === "boolean") result[key] = item.value === "true";
    else if (item.type === "json") {
      try {
        result[key] = JSON.parse(item.value || "{}");
      } catch {
        result[key] = item.value;
      }
    } else result[key] = item.value;
  }
  return result;
}

/** 纯算法：将领域入参对象反序列化为可视化字段集合（JSON → 表单双向同步）。 */
export function deserializeInputFields(inputs: Record<string, unknown>): InputParamField[] {
  return Object.entries(inputs || {}).map(([key, value]) => {
    let type: InputParamType = "string";
    let strVal = String(value ?? "");
    if (typeof value === "number") type = "number";
    else if (typeof value === "boolean") type = "boolean";
    else if (typeof value === "object" && value !== null) {
      type = "json";
      strVal = JSON.stringify(value);
    }
    return { id: makeFieldId(), key, type, value: strVal };
  });
}
