/** L5 评测飞轮领域层：纯 TS，雷达坐标轴与维度变化聚合计算。 */
export function computeRadarAxes(report: any): Array<{ label: string; value: number }> {
  const dims = report?.summary?.dimension_scores || {};
  const axes = Object.entries(dims).map(([label, value]) => ({ label, value: Number(value) }));
  if (axes.length) return axes;
  const cats = report?.summary?.category_pass_rates || {};
  return Object.entries(cats).map(([label, value]) => ({ label, value: Number(value) }));
}

export function computeFailingCases(report: any, limit = 30): any[] {
  return (report?.case_results || [])
    .filter((c: any) => !c.passed || (c.failure_tags || []).length)
    .sort((a: any, b: any) => Number(a.total_score) - Number(b.total_score))
    .slice(0, limit);
}

export function computeDimensionRows(diff: any): Array<{ dimension: string; delta: number; status: string }> {
  const dims = diff?.dimension_deltas || {};
  return Object.entries(dims).map(([dimension, delta]) => ({
    dimension,
    delta: Number(delta),
    status: Number(delta) > 0 ? "improved" : Number(delta) < 0 ? "regressed" : "same",
  }));
}

export function scoreTone(score: number): "success" | "warning" | "danger" {
  if (score >= 0.8) return "success";
  if (score >= 0.5) return "warning";
  return "danger";
}

export function deltaTone(value: number): "success" | "danger" | "neutral" {
  if (value > 0) return "success";
  if (value < 0) return "danger";
  return "neutral";
}
