/** L4 用例层：知识空间资产、业务任务审计、RAG 检索调试的响应式状态编排。 */
import { computed, onMounted, reactive, ref } from "vue";
import { l4Api } from "../api/l4.api";
import { prettyJson } from "../domain/knowledge.entity";

export function useKnowledgeSpaces() {
  const spaces = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const reindexResult = ref<any>(null);
  const reindexing = reactive<Record<string, boolean>>({});

  const createOpen = ref(false);
  const creating = ref(false);
  const createForm = reactive({
    name: "", space_type: "document", description: "", tenant_id: "default",
    is_public: true, chunk_size: 800, chunk_overlap: 100,
  });

  const uploadOpen = ref(false);
  const uploading = ref(false);
  const uploadTarget = ref<any>(null);
  const uploadForm = reactive({ uri: "", title: "", content: "", kind: "document" });

  const mountOpen = ref(false);
  const mounting = ref(false);
  const mountTarget = ref<any>(null);
  const mountForm = reactive({ directory: "", max_files: 200, extensions: "" });

  function showNotice(msg: string) {
    notice.value = msg;
    window.setTimeout(() => {
      if (notice.value === msg) notice.value = "";
    }, 5000);
  }

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l4Api.listSpaces();
      spaces.value = data.spaces || [];
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function createSpace() {
    creating.value = true;
    error.value = "";
    try {
      const resp = await l4Api.createSpace({
        name: createForm.name,
        space_type: createForm.space_type,
        description: createForm.description || undefined,
        tenant_id: createForm.tenant_id,
        is_public: createForm.is_public,
        config: { chunk_size: Number(createForm.chunk_size), chunk_overlap: Number(createForm.chunk_overlap) },
      });
      createOpen.value = false;
      createForm.name = "";
      createForm.description = "";
      showNotice(`已创建空间 ${resp.id}（${resp.name}）`);
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      creating.value = false;
    }
  }

  async function removeSpace(row: any) {
    if (!window.confirm(`确认删除空间 ${row.name}（${row.id}）？级联删除其资产/切片/证据。`)) return;
    try {
      await l4Api.deleteSpace(row.id);
      showNotice(`空间 ${row.id} 已删除`);
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    }
  }

  function openUpload(row: any) {
    uploadTarget.value = row;
    Object.assign(uploadForm, { uri: "", title: "", content: "", kind: "document" });
    uploadOpen.value = true;
  }

  async function uploadDocument() {
    if (!uploadTarget.value) return;
    uploading.value = true;
    error.value = "";
    try {
      const resp = await l4Api.uploadDocument(uploadTarget.value.id, { ...uploadForm });
      uploadOpen.value = false;
      showNotice(`已导入文档 ${resp.artifact_id || resp.id || "成功"}`);
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      uploading.value = false;
    }
  }

  function openMount(row: any) {
    mountTarget.value = row;
    Object.assign(mountForm, { directory: "", max_files: 200, extensions: "" });
    mountOpen.value = true;
  }

  async function mountDirectory() {
    if (!mountTarget.value) return;
    mounting.value = true;
    error.value = "";
    try {
      const resp = await l4Api.mountDirectory(mountTarget.value.id, { ...mountForm });
      mountOpen.value = false;
      showNotice(`目录挂载完成，已发现 ${resp.files ?? 0} 个文件`);
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      mounting.value = false;
    }
  }

  async function reindex(row: any) {
    reindexing[row.id] = true;
    error.value = "";
    reindexResult.value = null;
    try {
      const cfg = row.config || {};
      const body: Record<string, any> = {};
      if (cfg.chunk_size) body.chunk_size = cfg.chunk_size;
      if (cfg.chunk_overlap !== undefined) body.chunk_overlap = cfg.chunk_overlap;
      const resp = await l4Api.reindexSpace(row.id, body);
      reindexResult.value = resp;
      showNotice(`空间 ${row.id} 重新切块完成：${resp.artifacts} 个文档 → ${resp.chunks} 个切片（移除旧切片 ${resp.removed_chunks}）`);
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      reindexing[row.id] = false;
    }
  }

  onMounted(() => void load());
  return {
    spaces, loading, error, notice, reindexResult, reindexing,
    createOpen, creating, createForm, uploadOpen, uploading, uploadTarget, uploadForm,
    mountOpen, mounting, mountTarget, mountForm,
    load, createSpace, removeSpace, openUpload, uploadDocument, openMount, mountDirectory, reindex,
  };
}

export function useTaskAudit() {
  const tasks = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const filters = reactive({ app_type: "", status: "", limit: 50 });
  const drawerOpen = ref(false);
  const selectedId = ref("");
  const detail = ref<any>(null);
  const steps = ref<any[]>([]);
  const events = ref<any[]>([]);
  const detailLoading = ref(false);

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l4Api.listTasks({
        app_type: filters.app_type || undefined,
        status: filters.status || undefined,
        limit: filters.limit,
      });
      tasks.value = data.tasks || [];
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function openDetail(task: any) {
    selectedId.value = task.id;
    drawerOpen.value = true;
    detailLoading.value = true;
    error.value = "";
    try {
      const [d, s, e] = await Promise.all([
        l4Api.getTask(task.id),
        l4Api.getTaskSteps(task.id),
        l4Api.getTaskEvents(task.id),
      ]);
      detail.value = d;
      steps.value = s.steps || [];
      events.value = e.events || [];
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      detailLoading.value = false;
    }
  }

  async function cancelTask() {
    if (!selectedId.value) return;
    if (!window.confirm("确认取消该任务？")) return;
    try {
      await l4Api.cancelTask(selectedId.value);
      notice.value = "任务已取消";
      await openDetail({ id: selectedId.value });
      await load();
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    }
  }

  function eventPreview(ev: any) {
    const raw = prettyJson(ev);
    return raw.length > 220 ? `${raw.slice(0, 220)}…` : raw;
  }

  onMounted(() => void load());
  return {
    tasks, loading, error, notice, filters, drawerOpen, selectedId, detail, steps, events, detailLoading,
    load, openDetail, cancelTask, eventPreview,
  };
}

export function useRagInspector() {
  const spaces = ref<any[]>([]);
  const loading = ref(false);
  const error = ref("");
  const searchForm = reactive({ space_ids: [] as string[], query: "", top_k: 8, mode: "hybrid" });
  const searchResult = ref<any>(null);
  const qaForm = reactive({ space_ids: [] as string[], question: "", top_k: 8 });
  const qaResult = ref<any>(null);
  const searching = ref(false);
  const asking = ref(false);

  const evidenceList = computed(() => searchResult.value?.evidences || searchResult.value?.hits || []);

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await l4Api.listSpaces();
      spaces.value = data.spaces || [];
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function search() {
    searching.value = true;
    error.value = "";
    try {
      searchResult.value = await l4Api.searchSpaces({ ...searchForm });
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      searching.value = false;
    }
  }

  async function ask() {
    asking.value = true;
    error.value = "";
    try {
      qaResult.value = await l4Api.ragQuery({ ...qaForm });
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    } finally {
      asking.value = false;
    }
  }

  onMounted(() => void load());
  return { spaces, loading, error, searchForm, searchResult, qaForm, qaResult, searching, asking, evidenceList, load, search, ask };
}
