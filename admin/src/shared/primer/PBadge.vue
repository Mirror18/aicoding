<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: "neutral" | "success" | "danger" | "warning" | "info" | "purple";
  }>(),
  { tone: "neutral" },
);
</script>

<template>
  <span class="gh-badge" :class="tone !== 'neutral' ? `gh-badge-${tone}` : ''">
    <slot />
  </span>
</template>
