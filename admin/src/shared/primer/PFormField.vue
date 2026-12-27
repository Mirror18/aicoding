<script setup lang="ts">
defineProps<{ label: string; hint?: string; error?: string }>();
</script>

<template>
  <label class="block">
    <span class="gh-label">{{ label }}</span>
    <slot />
    <span v-if="hint && !error" class="gh-hint mt-1 block">{{ hint }}</span>
    <span v-if="error" class="mt-1 block text-[11px]" style="color: var(--danger)">{{ error }}</span>
  </label>
</template>
