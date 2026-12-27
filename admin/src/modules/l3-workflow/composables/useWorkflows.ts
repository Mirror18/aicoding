/** L3 用例层：工作流定义、人工审批、定时调度的业务状态编排。 */
import { reactive, ref } from "vue";
import { l3Api } from "../api/l3.api";

export function useWorkflows() {
  const workflows = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const createOpen = ref(false);
  const creating = ref(false);
  const detail = ref<any>(null);
  const detailOpen = ref(false);
  const form = reactive({
    id: "",
    yaml: `name: demo_flow
version: "1"
description: 示例工作流
steps:
  - id: echo_step
    type: tool
    name: 回显
    params:
      tool: echo
      args:
        message: "{{ inputs.message }}"
`,
  });

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l3Api.listWorkflows();
      workflows.value = data.workflows || [];
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function viewDetail(row: any) {
    try {
      detail.value = await l3Api.getWorkflow(row.workflow_id);
      detailOpen.value = true;
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    }
  }

  async function createWorkflow() {
    creating.value = true;
    error.value = "";
    try {
      const resp = await l3Api.createWorkflow({
        yaml: form.yaml,
        ...(form.id.trim() ? { id: form.id.trim() } : {}),
      });
      createOpen.value = false;
      notice.value = `已注册工作流 ${resp.workflow_id}（${resp.name} v${resp.version}）`;
      await load();
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      creating.value = false;
    }
  }

  return { workflows, loading, error, notice, createOpen, creating, detail, detailOpen, form, load, viewDetail, createWorkflow };
}

export function useApprovals() {
  const inbox = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const selectedKey = ref("");
  const comment = ref("");
  const approver = ref("admin");
  const deciding = ref(false);

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const runsResp = await l3Api.listRuns("SUSPENDED");
      const items: any[] = [];
      for (const run of runsResp.runs || []) {
        try {
          const detail = await l3Api.getRun(run.run_id);
          for (const approval of detail.pending_approvals || []) {
            items.push({
              runId: run.run_id,
              workflowId: detail.run?.workflow_id || run.workflow_id,
              runStatus: detail.run?.status || run.status,
              approval,
              steps: detail.steps || [],
              run: detail.run,
            });
          }
        } catch {
          /* skip individual run errors */
        }
      }
      inbox.value = items;
      if (selectedKey.value && !items.some((i) => `${i.runId}::${i.approval.step_id}` === selectedKey.value)) {
        selectedKey.value = "";
      }
      if (!selectedKey.value && items.length) {
        selectedKey.value = `${items[0].runId}::${items[0].approval.step_id}`;
      }
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function decide(decision: "approve" | "reject") {
    const item = inbox.value.find((i) => `${i.runId}::${i.approval.step_id}` === selectedKey.value);
    if (!item) return;
    deciding.value = true;
    error.value = "";
    try {
      const resp = await l3Api.decideApproval(item.runId, item.approval.step_id, {
        decision,
        comment: comment.value,
        approver: approver.value || undefined,
      });
      notice.value = `已${decision === "approve" ? "批准" : "拒绝"} ${item.approval.step_id}：run 状态=${resp.status}, current_step=${resp.current_step || "—"}`;
      comment.value = "";
      selectedKey.value = "";
      await load();
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      deciding.value = false;
    }
  }

  return { inbox, loading, error, notice, selectedKey, comment, approver, deciding, load, decide };
}

export function useSchedules() {
  const schedules = ref<any[]>([]);
  const workflows = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const createOpen = ref(false);
  const creating = ref(false);
  const form = reactive<{
    workflow_id: string;
    cron_expr: string;
    inputs: Record<string, any>;
    is_active: boolean;
  }>({ workflow_id: "", cron_expr: "*/5 * * * *", inputs: {}, is_active: true });

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const [s, w] = await Promise.all([l3Api.listSchedules(), l3Api.listWorkflows()]);
      schedules.value = s.schedules || [];
      workflows.value = w.workflows || [];
      if (!form.workflow_id && workflows.value.length) form.workflow_id = workflows.value[0].workflow_id;
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function createSchedule() {
    creating.value = true;
    error.value = "";
    try {
      const resp = await l3Api.createSchedule({ ...form });
      createOpen.value = false;
      notice.value = `已创建定时调度 ${resp.schedule_id}（${resp.cron_expr}）`;
      await load();
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    } finally {
      creating.value = false;
    }
  }

  async function action(row: any, act: "activate" | "pause" | "fire") {
    error.value = "";
    try {
      const resp = await l3Api.scheduleAction(row.schedule_id, act);
      notice.value =
        act === "fire"
          ? `已手动触发 ${row.schedule_id}：${JSON.stringify(resp).slice(0, 200)}`
          : `调度 ${row.schedule_id} 已${act === "activate" ? "激活" : "暂停"}`;
      await load();
    } catch (err) {
      error.value = l3Api.errorMessage(err);
    }
  }

  return { schedules, workflows, loading, error, notice, createOpen, creating, form, load, createSchedule, action };
}
