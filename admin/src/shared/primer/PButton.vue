<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: "default" | "primary" | "accent" | "danger" | "ghost";
    size?: "xs" | "sm" | "md";
    loading?: boolean;
    disabled?: boolean;
    type?: "button" | "submit";
  }>(),
  { variant: "default", size: "md", loading: false, disabled: false, type: "button" },
);
const emit = defineEmits<{ (e: "click", ev: MouseEvent): void }>();
</script>

<template>
  <button
    :type="type"
    class="gh-btn"
    :class="[
      `gh-btn-${variant}`,
      size === 'sm' ? 'gh-btn-sm' : '',
      size === 'xs' ? 'px-1.5 py-0.5 text-[10px] leading-tight' : '',
      loading ? 'opacity-70' : '',
    ]"
    :disabled="disabled || loading"
    @click="emit('click', $event)"
  >
    <span v-if="loading" class="inline-block gh-spin">◌</span>
    <slot />
  </button>
</template>
