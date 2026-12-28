<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import POcticon from "@/shared/primer/POcticon.vue";
import { loadAuth, type AuthState } from "@/shared/auth";
import { authApi } from "@/modules/auth/api/auth.api";
import { RouteNames } from "../router/routes.config";

const router = useRouter();
const isOpen = ref(false);

// 登录态：来自 auth-service 的真实账号信息；未登录时回退到访客展示。
const auth = ref<AuthState | null>(loadAuth());
const currentUser = computed(() => {
  if (!auth.value) {
    return {
      name: "未登录",
      email: "-",
      roles: [] as string[],
      tenant: "-",
      avatarBg: "bg-gray-600",
    };
  }
  const roles = auth.value.roles || [];
  return {
    name: auth.value.username,
    email: `${auth.value.username}@auth-service`,
    roles,
    tenant: auth.value.tenant_id || "default",
    avatarBg: roles.includes("admin") ? "bg-blue-600" : "bg-emerald-600",
  };
});

function toggleDropdown() {
  isOpen.value = !isOpen.value;
}

function closeDropdown() {
  isOpen.value = false;
}

function navigateTo(routeName: string) {
  closeDropdown();
  router.push({ name: routeName });
}

function handleLogout() {
  closeDropdown();
  const refreshToken = loadAuth()?.refresh_token;
  void authApi.logout(refreshToken); // 吊销 refresh token（静默失败不阻塞）
  localStorage.removeItem("aicoding.admin.auth.v1");
  window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && isOpen.value) {
    closeDropdown();
  }
}

onMounted(() => {
  document.addEventListener("keydown", handleKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", handleKeydown);
});
</script>

<template>
  <div class="relative select-none">
    <!-- 顶栏用户头像胶囊触发按键 -->
    <button
      type="button"
      class="flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer hover:brightness-110 active:scale-98"
      :style="{ borderColor: 'var(--border)', background: 'var(--panel2)', color: 'var(--text)' }"
      title="用户中心与跨区跳转"
      @click.stop="toggleDropdown"
    >
      <div
        class="flex h-5.5 w-5.5 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-sm shrink-0"
        :class="currentUser.avatarBg"
      >
        {{ currentUser.name.slice(0, 1) }}
      </div>
      <div class="flex flex-col items-start leading-none hidden sm:flex">
        <span class="max-w-[110px] truncate text-[12px] font-semibold">{{ currentUser.name }}</span>
        <span class="text-[9px] text-[var(--muted)]">{{ currentUser.roles[0] || "未登录" }}</span>
      </div>
      <POcticon name="chevron-down" :size="11" class="opacity-60 shrink-0" />
    </button>

    <!-- 使用 Teleport 挂载至 body 顶层，彻底突破所有父级 Stacking Context / backdrop-filter 阻隔，拥有全站最高优先级 -->
    <Teleport to="body">
      <!-- 隐形点击遮罩（负责任意空白处点击关闭弹窗） -->
      <div
        v-if="isOpen"
        class="fixed inset-0 z-[99998] bg-transparent cursor-default"
        @click="closeDropdown"
      />

      <!-- 下拉面板主体（z-[99999] 绝对置顶，绝不被任何页面卡片、抽屉或图表遮挡） -->
      <div
        v-if="isOpen"
        class="fixed right-5 top-14 w-72 rounded-lg border p-1.5 shadow-2xl z-[99999] text-xs transition-all duration-150 animate-in fade-in zoom-in-95"
        :style="{
          borderColor: 'var(--border)',
          background: 'var(--panel)',
          color: 'var(--text)',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.55), 0 0 0 1px var(--border)',
        }"
        @click.stop
      >
        <!-- 1. 当前已登录用户信息卡片 -->
        <div class="rounded-md border p-2.5 mb-1.5" :style="{ borderColor: 'var(--border-soft)', background: 'var(--panel2)' }">
          <div class="flex items-center gap-2.5">
            <div
              class="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white shrink-0 shadow-sm"
              :class="currentUser.avatarBg"
            >
              {{ currentUser.name.slice(0, 1) }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="font-bold truncate text-[13px]">{{ currentUser.name }}</div>
              <div class="text-[11px] truncate" :style="{ color: 'var(--muted)' }">{{ currentUser.email }}</div>
            </div>
          </div>
          <div class="mt-2 flex items-center justify-between pt-1.5 border-t border-[var(--border-soft)]">
            <span v-if="currentUser.roles.length" class="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/20">
              {{ currentUser.roles.join(" / ") }}
            </span>
            <span v-else class="text-[10px] text-[var(--muted)]">访客</span>
            <span class="text-[10px] text-[var(--muted)] font-mono">{{ currentUser.tenant }}</span>
          </div>
        </div>

        <!-- 2. 核心跨区跳转（满足后续登录通过头像/下拉快速切换区域需求） -->
        <div class="space-y-0.5 py-1">
          <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            快速跨区跳转
          </div>

          <!-- 跳转到功能区（业务工作台） -->
          <button
            type="button"
            class="flex w-full items-center justify-between rounded px-2.5 py-2 transition text-left cursor-pointer hover:bg-[var(--panel2)] group"
            @click="navigateTo(RouteNames.WORKSPACE_RAG)"
          >
            <div class="flex items-center gap-2.5">
              <div class="flex h-6 w-6 items-center justify-center rounded bg-blue-500/15 text-blue-400">
                <POcticon name="zap" :size="13" />
              </div>
              <div>
                <div class="font-semibold text-[12px] group-hover:text-blue-400 transition">🚀 前往 AI 业务工作台</div>
                <div class="text-[10px] text-[var(--muted)]">RAG / Research / Coding / Playground</div>
              </div>
            </div>
            <span class="text-[11px] text-blue-400 opacity-0 group-hover:opacity-100 transition">进入 →</span>
          </button>

          <!-- 跳转到后台区（系统管控中心） -->
          <button
            type="button"
            class="flex w-full items-center justify-between rounded px-2.5 py-2 transition text-left cursor-pointer hover:bg-[var(--panel2)] group"
            @click="navigateTo(RouteNames.CONSOLE_L1)"
          >
            <div class="flex items-center gap-2.5">
              <div class="flex h-6 w-6 items-center justify-center rounded bg-amber-500/15 text-amber-400">
                <POcticon name="tools" :size="13" />
              </div>
              <div>
                <div class="font-semibold text-[12px] group-hover:text-amber-400 transition">🛠️ 前往 系统管控中心</div>
                <div class="text-[10px] text-[var(--muted)]">L0-L5 微服务治理与运维</div>
              </div>
            </div>
            <span class="text-[11px] text-amber-400 opacity-0 group-hover:opacity-100 transition">进入 →</span>
          </button>

          <!-- 跳转到独立的服务与功能目录页 -->
          <button
            type="button"
            class="flex w-full items-center justify-between rounded px-2.5 py-2 transition text-left cursor-pointer hover:bg-[var(--panel2)] group"
            @click="navigateTo(RouteNames.SERVICE_DIRECTORY)"
          >
            <div class="flex items-center gap-2.5">
              <div class="flex h-6 w-6 items-center justify-center rounded bg-emerald-500/15 text-emerald-400">
                <POcticon name="apps" :size="13" />
              </div>
              <div>
                <div class="font-semibold text-[12px] group-hover:text-emerald-400 transition">🧭 功能与服务全景总目录</div>
                <div class="text-[10px] text-[var(--muted)]">两区分立的卡片导航矩阵列表</div>
              </div>
            </div>
            <span class="text-[11px] text-emerald-400 opacity-0 group-hover:opacity-100 transition">查看 →</span>
          </button>
        </div>

        <!-- 3. 当前账号角色与租户（来自 auth-service JWT） -->
        <div class="border-t pt-1.5 mt-1 px-2" :style="{ borderColor: 'var(--border-soft)' }">
          <div class="px-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">账号角色</div>
          <div class="flex flex-wrap gap-1 px-0.5">
            <span
              v-for="r in currentUser.roles"
              :key="r"
              class="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/20"
            >{{ r }}</span>
            <span v-if="!currentUser.roles.length" class="text-[10px] text-[var(--muted)]">无角色信息</span>
          </div>
        </div>

        <!-- 4. 系统设置与退出操作 -->
        <div class="border-t pt-1.5 mt-1.5 space-y-0.5" :style="{ borderColor: 'var(--border-soft)' }">
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded px-2.5 py-1.5 transition text-left cursor-pointer hover:bg-[var(--panel2)]"
            @click="navigateTo(RouteNames.SETTINGS)"
          >
            <POcticon name="gear" :size="13" />
            <span>服务端口与凭据配置</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center gap-2 rounded px-2.5 py-1.5 transition text-left cursor-pointer text-red-400 hover:bg-red-500/10"
            @click="handleLogout"
          >
            <POcticon name="sign-out" :size="13" />
            <span>注销退出登录</span>
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>
