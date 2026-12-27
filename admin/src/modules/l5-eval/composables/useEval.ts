/** L5 用例层：评测报告雷达视图与基线比对固化流程。 */
import { computed, onMounted, ref } from "vue";
import { l5Api } from "../api/l5.api";
import { computeDimensionRows, computeFailingCases, computeRadarAxes } from "../domain/eval.entity";

export function useEvalRadar() {
  const reports = ref<any[]>([]);
  const selected = ref("latest");
  const report = ref<any>(null);
  const loading = ref(false);
  const error = ref("");

  const summary = computed(() => report.value?.summary || null);
  const radarAxes = computed(() => computeRadarAxes(report.value));
  const passed = computed(() => report.value?.gate?.passed);
  const failingCases = computed(() => computeFailingCases(report.value));

  async function loadReports() {
    try {
      reports.value = (await l5Api.listReports()).reports || [];
    } catch {
      reports.value = [];
    }
  }

  async function loadReport() {
    loading.value = true;
    error.value = "";
    try {
      report.value = await l5Api.getReport(selected.value);
    } catch (err) {
      error.value = l5Api.errorMessage(err);
      report.value = null;
    } finally {
      loading.value = false;
    }
  }

  onMounted(async () => {
    await loadReports();
    await loadReport();
  });

  return { reports, selected, report, loading, error, summary, radarAxes, passed, failingCases, loadReports, loadReport };
}

export function useEvalBaseline() {
  const reports = ref<any[]>([]);
  const current = ref("latest");
  const report = ref<any>(null);
  const baseline = ref<any>(null);
  const baselineMeta = ref<any>(null);
  const diff = ref<any>(null);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const promoting = ref(false);

  const dimensionRows = computed(() => computeDimensionRows(diff.value));

  async function loadReports() {
    try {
      reports.value = (await l5Api.listReports()).reports || [];
    } catch {
      reports.value = [];
    }
  }

  async function loadAll() {
    loading.value = true;
    error.value = "";
    notice.value = "";
    try {
      const [rep, baseResp] = await Promise.all([l5Api.getReport(current.value), l5Api.getBaseline()]);
      report.value = rep;
      baseline.value = baseResp?.baseline || null;
      baselineMeta.value = baseResp || null;
      diff.value = null;
      try {
        diff.value = (await l5Api.diffBaseline(current.value))?.diff || null;
      } catch {
        diff.value = rep.baseline_diff || null;
      }
    } catch (err) {
      error.value = l5Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function promote() {
    if (!window.confirm(`确认将报告「${current.value}」固化发布为系统最新基线？`)) return;
    promoting.value = true;
    error.value = "";
    try {
      const resp = await l5Api.promoteBaseline(current.value);
      notice.value = `已固化基线：${resp.source} → ${resp.baseline}（total_score=${resp.total_score}）`;
      await loadAll();
    } catch (err) {
      error.value = l5Api.errorMessage(err);
    } finally {
      promoting.value = false;
    }
  }

  onMounted(async () => {
    await loadReports();
    await loadAll();
  });

  return {
    reports, current, report, baseline, baselineMeta, diff, loading, error, notice, promoting,
    dimensionRows, loadReports, loadAll, promote,
  };
}
