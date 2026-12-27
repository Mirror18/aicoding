<script setup lang="ts">
import HostApp from "./host/App.vue";

const standalone = Boolean(import.meta.env.VITE_STANDALONE_LAYER);
</script>

<template>
  <HostApp v-if="!standalone" />
  <router-view v-else />
</template>
