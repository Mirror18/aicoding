<script setup lang="ts">
defineProps<{ title?: string; hint?: string }>();
</script>

<template>
  <div class="gh-empty" role="status">
    <div class="text-sm">{{ title || "暂无数据" }}</div>
    <div v-if="hint" class="text-meta">{{ hint }}</div>
    <slot />
  </div>
</template>
