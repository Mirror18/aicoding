import { describe, it, expect } from "vitest";
import {
  isTerminal, canResume, canCancel, normalizeStatus, summarizeRuns,
  type RunEntity,
} from "../../src/modules/l3-workflow/domain/status.entity";
import { dtoToRunEntity, dtoListToRunEntities } from "../../src/modules/l3-workflow/api/run.adapter";

describe("Domain 纯函数（零框架依赖）", () => {
  it("状态机断言", () => {
    expect(isTerminal("SUCCEEDED")).toBe(true);
    expect(isTerminal("FAILED")).toBe(true);
    expect(isTerminal("RUNNING")).toBe(false);
    expect(canResume("SUSPENDED")).toBe(true);
    expect(canResume("SUCCEEDED")).toBe(false);
    expect(canCancel("PENDING")).toBe(true);
    expect(canCancel("CANCELLED")).toBe(false);
  });

  it("脏枚举归一为受控值", () => {
    expect(normalizeStatus("suspended")).toBe("SUSPENDED");
    expect(normalizeStatus("UNKNOWN_VALUE")).toBe("PENDING");
    expect(normalizeStatus(undefined)).toBe("PENDING");
  });

  it("运行汇总统计", () => {
    const runs: RunEntity[] = [
      { id: "1", workflowId: "wf", status: "SUCCEEDED", createdAt: "", stepCount: 3, durationMs: 100, errorMessage: null },
      { id: "2", workflowId: "wf", status: "FAILED", createdAt: "", stepCount: 2, durationMs: 300, errorMessage: "boom" },
      { id: "3", workflowId: "wf", status: "RUNNING", createdAt: "", stepCount: 1, durationMs: null, errorMessage: null },
    ];
    expect(summarizeRuns(runs)).toEqual({
      total: 3, active: 1, suspended: 0, succeeded: 1, failed: 1, avgDurationMs: 200,
    });
  });
});

describe("Adapter 防腐层（DTO → Entity）", () => {
  it("清洗异构字段与脏值", () => {
    const entity = dtoToRunEntity({
      run_id: "r-1",
      workflow: "wf-a",
      status: "suspended",
      step_runs: [{}, {}],
      duration_ms: "250",
      error: { message: "timeout" },
    });
    expect(entity).toEqual({
      id: "r-1", workflowId: "wf-a", status: "SUSPENDED", createdAt: "",
      stepCount: 2, durationMs: 250, errorMessage: "timeout",
    });
  });

  it("容忍空值与多形态列表", () => {
    expect(dtoListToRunEntities({ runs: [{ id: "a" }] })[0].id).toBe("a");
    expect(dtoListToRunEntities({ items: [{ run_id: "b", status: "RUNNING" }] })[0].status).toBe("RUNNING");
    expect(dtoListToRunEntities(null)).toEqual([]);
  });
});
