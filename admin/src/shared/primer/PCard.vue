<script setup lang="ts">
defineProps<{
  title?: string;
  subtitle?: string;
  flat?: boolean;
}>();
</script>

<template>
  <section :class="flat ? 'gh-card-flat' : 'gh-card'">
    <header v-if="title || $slots.actions" class="gh-section-title">
      <div>
        <h3 v-if="title" class="gh-title">{{ title }}</h3>
        <p v-if="subtitle" class="gh-subtitle mt-0.5">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions" class="flex items-center gap-2">
        <slot name="actions" />
      </div>
    </header>
    <slot />
  </section>
</template>
