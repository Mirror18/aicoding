<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import PButton from "@/shared/primer/PButton.vue";
import POcticon from "@/shared/primer/POcticon.vue";

const route = useRoute();
const router = useRouter();
const from = computed(() => (route.query.from as string) || "/");

function backHome() {
  router.push("/");
}
</script>

<template>
  <div class="flex h-full items-center justify-center p-8">
    <div class="max-w-md text-center space-y-4">
      <div class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-500/10 text-red-400">
        <POcticon name="shield" :size="28" />
      </div>
      <h2 class="text-lg font-bold">403 · 无权访问</h2>
      <p class="text-sm" style="color: var(--muted)">
        当前账号角色不足，无法访问 <code class="gh-mono">{{ from }}</code>。
        如需权限请联系管理员在「用户与角色管理」中调整。
      </p>
      <PButton @click="backHome()">返回全景拓扑</PButton>
    </div>
  </div>
</template>
