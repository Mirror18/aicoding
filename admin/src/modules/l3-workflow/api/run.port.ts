/** 简洁架构落地样例（Port）：用例层只依赖语义契约，不感知 URL 与传输协议。 */
import type { RunEntity } from "../domain/status.entity";

export interface RunQuery {
  status?: string;
  limit?: number;
}

export interface RunRepositoryPort {
  listRuns(query?: RunQuery): Promise<RunEntity[]>;
  getRun(runId: string): Promise<RunEntity>;
  resumeRun(runId: string): Promise<void>;
  cancelRun(runId: string): Promise<void>;
}
