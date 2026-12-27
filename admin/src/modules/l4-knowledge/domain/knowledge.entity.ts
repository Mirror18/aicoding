/** L4 知识与应用领域层：纯 TS，状态色调与时间戳格式化。 */
export function taskStatusTone(status: string): "success" | "danger" | "warning" | "info" | "neutral" {
  if (status === "completed") return "success";
  if (status === "failed") return "danger";
  if (status === "waiting_approval") return "warning";
  if (status === "running") return "info";
  return "neutral";
}

export function spaceTypeTone(spaceType: string): "purple" | "info" | "neutral" {
  if (spaceType === "code_repo") return "purple";
  if (spaceType === "web_snapshot") return "info";
  return "neutral";
}

export function formatL4Time(ts?: string): string {
  return String(ts || "").replace("T", " ").replace("Z", "").slice(0, 19);
}

export function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
