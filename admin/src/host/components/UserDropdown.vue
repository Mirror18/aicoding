<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import POcticon from "@/shared/primer/POcticon.vue";
import { RouteNames } from "../router/routes.config";

const router = useRouter();
const isOpen = ref(false);
const dropdownRef = ref<HTMLElement | null>(null);

// 预留登录中心用户上下文（当前为本地标准管理员模型）
const currentUser = ref({
  name: "系统管理员",
  email: "admin@aicoding.local",
  role: "Cluster Admin",
  tenant: "default",
});

function toggle() {
  isOpen.value = !isOpen.value;
}

function close() {
  isOpen.value = false;
}

function navigate(routeName: string) {
  close();
  router.push({ name: routeName });
}

function handleClickOutside(e: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(e.target as Node)) {
    close();
  }
}

onMounted(() => {
  window.addEventListener("click", handleClickOutside);
});

onBeforeUnmount(() => {
  window.removeEventListener("click", handleClickOutside);
});
</script>

<template>
  <div ref="dropdownRef" class="relative select-none">
    <!-- 用户头像胶囊按键 -->
    <button
      type="button"
      class="flex items-center gap-2 rounded-full border px-2 py-1 text-xs font-medium transition cursor-pointer"
      :style="{ borderColor: 'var(--border)', background: 'var(--panel2)', color: 'var(--text)' }"
      title="用户与工作空间中心"
      @click.stop="toggle"
    >
      <div class="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white shadow-sm shrink-0">
        {{ currentUser.name.slice(0, 1) }}
      </div>
      <span class="max-w-[100px] truncate hidden sm:inline">{{ currentUser.name }}</span>
      <POcticon name="chevron-down" :size="11" class="opacity-60" />
    </button>

    <!-- 下拉选项菜单面板 -->
    <div
      v-if="isOpen"
      class="absolute right-0 top-full mt-2 w-64 rounded-md border p-1 shadow-xl z-50 text-xs"
      :style="{ borderColor: 'var(--border)', background: 'var(--panel)', color: 'var(--text)' }"
      @click.stop
    >
      <!-- 用户基本信息头 -->
      <div class="border-b px-3 py-2" :style="{ borderColor: 'var(--border-soft)' }">
        <div class="font-semibold text-sm">{{ currentUser.name }}</div>
        <div class="text-[11px]" :style="{ color: 'var(--muted)' }">{{ currentUser.email }}</div>
        <div class="mt-1.5 flex items-center gap-1.5">
          <span class="rounded px-1.5 py-0.2 text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/20">
            {{ currentUser.role }}
          </span>
          <span class="text-[10px]" :style="{ color: 'var(--muted)' }">租户: {{ currentUser.tenant }}</span>
        </div>
      </div>

      <!-- 工作区快速直达分组 -->
      <div class="py-1 space-y-0.5">
        <button
          type="button"
          class="flex w-full items-center justify-between rounded px-2.5 py-1.5 transition text-left cursor-pointer hover:bg-[var(--panel2)]"
          @click="navigate(RouteNames.WORKSPACE_RAG)"
        >
          <div class="flex items-center gap-2">
            <POcticon name="zap" :size="13" class="text-blue-400" />
            <span>进入 AI 业务工作台</span>
          </div>
          <span class="text-[10px] text-[var(--muted)]">前台</span>
        </button>

        <button
          type="button"
          class="flex w-full items-center justify-between rounded px-2.5 py-1.5 transition text-left cursor-pointer hover:bg-[var(--panel2)]"
          @click="navigate(RouteNames.CONSOLE_L1)"
        >
          <div class="flex items-center gap-2">
            <POcticon name="tools" :size="13" class="text-amber-400" />
            <span>进入 系统管控治理中心</span>
          </div>
          <span class="text-[10px] text-[var(--muted)]">后台</span>
        </button>

        <button
          type="button"
          class="flex w-full items-center justify-between rounded px-2.5 py-1.5 transition text-left cursor-pointer hover:bg-[var(--panel2)]"
          @click="navigate(RouteNames.SERVICE_DIRECTORY)"
        >
          <div class="flex items-center gap-2">
            <POcticon name="apps" :size="13" class="text-emerald-400" />
            <span>全局服务与功能总目录</span>
          </div>
          <span class="text-[10px] text-[var(--muted)]">/directory</span>
        </button>
      </div>

      <!-- 系统级配置与退出登录预留 -->
      <div class="border-t pt-1" :style="{ borderColor: 'var(--border-soft)' }">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded px-2.5 py-1.5 transition text-left cursor-pointer hover:bg-[var(--panel2)]"
          @click="navigate(RouteNames.SETTINGS)"
        >
          <POcticon name="gear" :size="13" />
          <span>服务端口与凭据配置</span>
        </button>

        <button
          type="button"
          class="flex w-full items-center gap-2 rounded px-2.5 py-1.5 transition text-left cursor-pointer text-red-400 hover:bg-red-500/10"
          @click="close"
        >
          <POcticon name="sign-out" :size="13" />
          <span>注销退出 (已预留单点登录插槽)</span>
        </button>
      </div>
    </div>
  </div>
</template>
