/** L1 模型网关领域层：纯 TS，Key 统计与用量展示聚合。 */
export interface KeyStatsEntity {
  total: number;
  active: number;
  revoked: number;
  totalRpm: number;
}

export function computeKeyStats(keys: any[]): KeyStatsEntity {
  return {
    total: keys.length,
    active: keys.filter((k) => k.status === "active").length,
    revoked: keys.filter((k) => k.status === "revoked").length,
    totalRpm: keys
      .filter((k) => k.status === "active")
      .reduce((sum, k) => sum + (Number(k.rpm_limit) || 0), 0),
  };
}

export function keyStatusTone(status: string): "success" | "warning" | "danger" {
  if (status === "active") return "success";
  if (status === "disabled") return "warning";
  return "danger";
}
