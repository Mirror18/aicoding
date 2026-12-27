import { computed, ref, type Ref } from "vue";

export function useClientPagination<T>(sourceList: Ref<T[]>, defaultPageSize = 20) {
  const page = ref(1);
  const pageSize = ref(defaultPageSize);

  const total = computed(() => sourceList.value.length);
  const pagedList = computed(() => {
    const start = (page.value - 1) * pageSize.value;
    return sourceList.value.slice(start, start + pageSize.value);
  });

  function resetPage() {
    page.value = 1;
  }

  return {
    page,
    pageSize,
    total,
    pagedList,
    resetPage,
  };
}
