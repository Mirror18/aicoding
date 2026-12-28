<script setup lang="ts">
import { onMounted, ref } from "vue";
import { authFetch } from "@/shared/auth";

const items = ref<any[]>([]);
const error = ref("");
const loading = ref(false);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const res = await authFetch("/api/audit/logs?limit=100");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    items.value = data.items || [];
  } catch (e: any) {
    error.value = e?.message || "加载失败";
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>

<template>
  <section class="audit">
    <header><h2>审计日志</h2><button @click="load" :disabled="loading">刷新</button></header>
    <p v-if="error" class="error">{{ error }}</p>
    <table>
      <thead><tr><th>时间</th><th>操作者</th><th>动作</th><th>资源</th><th>结果</th><th>Trace ID</th></tr></thead>
      <tbody>
        <tr v-for="row in items" :key="row.id">
          <td>{{ row.ts }}</td><td>{{ row.actor_id }}</td><td>{{ row.action }}</td>
          <td>{{ row.resource }}</td><td>{{ row.result }}</td><td>{{ row.trace_id || "-" }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!items.length && !error" class="empty">暂无审计记录</p>
  </section>
</template>

<style scoped>
.audit { padding: 20px; }
header { display: flex; align-items: center; justify-content: space-between; }
h2 { margin: 0; font-size: 18px; }
button { padding: 6px 12px; border: 1px solid #d0d7de; border-radius: 6px; background: #fff; cursor: pointer; }
table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 13px; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #d8dee4; }
th { background: #f6f8fa; }
.error { color: #cf222e; }
.empty { color: #656d76; }
</style>
