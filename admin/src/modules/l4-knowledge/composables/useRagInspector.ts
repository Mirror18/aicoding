/** L4 用例层：RAG 检索调试台（切块召回 + 反幻觉问答）状态编排。 */
import { computed, onMounted, ref } from "vue";
import { l4Api } from "../api/l4.api";

export function useRagInspector() {
  const spaces = ref<any[]>([]);
  const selectedSpaceIds = ref<string[]>([]);
  const query = ref("退款多久到账");
  const topK = ref(5);
  const loading = ref(false);
  const error = ref("");
  const hits = ref<any[]>([]);

  const qaQuery = ref("");
  const qaLoading = ref(false);
  const qaError = ref("");
  const qaResult = ref<any>(null);
  const qaMode = ref(false);

  const selectedSummary = computed(() =>
    selectedSpaceIds.value.length ? `${selectedSpaceIds.value.length} 个空间` : "全部空间",
  );

  function toggleSpace(id: string) {
    if (selectedSpaceIds.value.includes(id)) {
      selectedSpaceIds.value = selectedSpaceIds.value.filter((s) => s !== id);
    } else {
      selectedSpaceIds.value = [...selectedSpaceIds.value, id];
    }
  }

  async function loadSpaces() {
    try {
      const data = await l4Api.listSpaces();
      spaces.value = data.spaces || [];
      if (!selectedSpaceIds.value.length && spaces.value.length) {
        selectedSpaceIds.value = [spaces.value[0].id];
      }
    } catch (err) {
      error.value = l4Api.errorMessage(err);
    }
  }

  async function search() {
    if (!query.value.trim()) {
      error.value = "请输入检索查询";
      return;
    }
    loading.value = true;
    error.value = "";
    try {
      const body: Record<string, any> = { query: query.value, top_k: Number(topK.value) };
      if (selectedSpaceIds.value.length) body.space_ids = selectedSpaceIds.value;
      const data = await l4Api.searchSpaces(body);
      hits.value = data.hits || [];
    } catch (err) {
      error.value = l4Api.errorMessage(err);
      hits.value = [];
    } finally {
      loading.value = false;
    }
  }

  async function runQa() {
    if (!qaQuery.value.trim()) {
      qaError.value = "请输入问题";
      return;
    }
    qaLoading.value = true;
    qaError.value = "";
    qaResult.value = null;
    try {
      qaResult.value = await l4Api.ragQuery({
        query: qaQuery.value,
        space_ids: selectedSpaceIds.value,
        top_k: Number(topK.value),
      });
    } catch (err) {
      qaError.value = l4Api.errorMessage(err);
    } finally {
      qaLoading.value = false;
    }
  }

  onMounted(() => void loadSpaces());
  return {
    spaces, selectedSpaceIds, query, topK, loading, error, hits,
    qaQuery, qaLoading, qaError, qaResult, qaMode, selectedSummary,
    toggleSpace, loadSpaces, search, runQa,
  };
}
