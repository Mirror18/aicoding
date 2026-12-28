<script setup lang="ts">
/** 注册页（表现层）：Headless UI + Tailwind，仅调用 authApi。 */
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { Dialog, DialogPanel, TransitionChild, TransitionRoot } from "@headlessui/vue";
import {
  ComputerDesktopIcon,
  LockClosedIcon,
  UserIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  IdentificationIcon,
} from "@heroicons/vue/24/outline";
import { authApi } from "../api/auth.api";
import {
  validateRegister,
  passwordStrength,
  STRENGTH_LABELS,
  STRENGTH_COLORS,
  type FieldError,
} from "../domain/auth.entity";

const router = useRouter();

const username = ref("");
const displayName = ref("");
const password = ref("");
const confirmPassword = ref("");
const loading = ref(false);
const serverError = ref("");
const successMessage = ref("");
const fieldErrors = ref<FieldError[]>([]);

const passwordScore = computed(() => passwordStrength(password.value));
const errorFor = (field: FieldError["field"]) => fieldErrors.value.find((e) => e.field === field)?.message;
const usernameError = computed(() => errorFor("username"));
const passwordError = computed(() => errorFor("password"));
const confirmError = computed(() => errorFor("confirmPassword"));

function inputClass(err?: string) {
  return err
    ? "border-red-500/50 bg-slate-800/80 focus:border-red-500 focus:ring-red-500/30"
    : "border-slate-700 bg-slate-800/80 focus:border-blue-500 focus:ring-blue-500/30";
}

async function submit() {
  serverError.value = "";
  successMessage.value = "";
  fieldErrors.value = validateRegister({
    username: username.value,
    password: password.value,
    confirmPassword: confirmPassword.value,
    display_name: displayName.value,
  });
  if (fieldErrors.value.length) return;
  loading.value = true;
  try {
    const result = await authApi.register({
      username: username.value,
      password: password.value,
      confirmPassword: confirmPassword.value,
      display_name: displayName.value,
    });
    successMessage.value = result.message;
    // 注册成功后短暂展示再跳登录（带预填用户名）
    window.setTimeout(() => {
      void router.replace({ path: "/login", query: { username: username.value } });
    }, 1800);
  } catch (err: any) {
    serverError.value = err?.message || "注册失败，请稍后重试";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-10">
    <div class="pointer-events-none absolute inset-0" aria-hidden="true">
      <div class="absolute -top-40 left-1/2 h-96 w-[36rem] -translate-x-1/2 rounded-full bg-emerald-600/15 blur-3xl" />
      <div class="absolute bottom-0 left-1/4 h-72 w-72 rounded-full bg-blue-600/10 blur-3xl" />
      <div class="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0,rgba(2,6,23,0.9)_100%)]" />
    </div>

    <TransitionRoot appear :show="true" as="template">
      <Dialog as="div" class="relative z-10 w-full max-w-md" @close="() => {}">
        <TransitionChild
          enter="duration-300 ease-out"
          enter-from="opacity-0 scale-95 translate-y-4"
          enter-to="opacity-100 scale-100 translate-y-0"
          leave="duration-200 ease-in"
          leave-from="opacity-100 scale-100"
          leave-to="opacity-0 scale-95"
        >
          <DialogPanel class="rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl backdrop-blur-xl">
            <div class="mb-7 text-center">
              <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-500/30">
                <ComputerDesktopIcon class="h-7 w-7 text-white" aria-hidden="true" />
              </div>
              <h1 class="text-xl font-bold tracking-tight text-white">创建账号</h1>
              <p class="mt-1.5 text-sm text-slate-400">首个注册用户自动获得 admin 角色</p>
            </div>

            <!-- 服务端错误 / 成功 -->
            <div
              v-if="serverError"
              class="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
              role="alert"
            >
              <ExclamationTriangleIcon class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ serverError }}</span>
            </div>
            <div
              v-if="successMessage"
              class="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-300"
              role="status"
            >
              <CheckCircleIcon class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ successMessage }}，正在跳转登录…</span>
            </div>

            <form class="space-y-4" @submit.prevent="submit">
              <!-- 用户名 -->
              <div>
                <label for="reg-username" class="mb-1.5 block text-sm font-medium text-slate-300">用户名 *</label>
                <div class="relative">
                  <UserIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="reg-username"
                    v-model="username"
                    type="text"
                    required
                    autocomplete="username"
                    placeholder="2-64 位字母数字或 _.-"
                    class="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:ring-2"
                    :class="inputClass(usernameError)"
                  />
                </div>
                <p v-if="usernameError" class="mt-1.5 text-xs text-red-400">{{ usernameError }}</p>
              </div>

              <!-- 显示名 -->
              <div>
                <label for="reg-display" class="mb-1.5 block text-sm font-medium text-slate-300">显示名（可选）</label>
                <div class="relative">
                  <IdentificationIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="reg-display"
                    v-model="displayName"
                    type="text"
                    autocomplete="nickname"
                    placeholder="控制台中展示的名称"
                    class="w-full rounded-lg border border-slate-700 bg-slate-800/80 py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              <!-- 密码 -->
              <div>
                <label for="reg-password" class="mb-1.5 block text-sm font-medium text-slate-300">密码 *</label>
                <div class="relative">
                  <LockClosedIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="reg-password"
                    v-model="password"
                    type="password"
                    required
                    autocomplete="new-password"
                    placeholder="至少 6 位"
                    class="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:ring-2"
                    :class="inputClass(passwordError)"
                  />
                </div>
                <div v-if="password" class="mt-2 flex items-center gap-2">
                  <div class="flex h-1 flex-1 gap-1 overflow-hidden rounded-full">
                    <div v-for="i in 3" :key="i" class="h-full flex-1 rounded-full transition-colors" :class="i <= passwordScore ? STRENGTH_COLORS[passwordScore] : 'bg-slate-700'" />
                  </div>
                  <span class="w-8 text-right text-[10px] text-slate-500">{{ STRENGTH_LABELS[passwordScore] }}</span>
                </div>
                <p v-if="passwordError" class="mt-1.5 text-xs text-red-400">{{ passwordError }}</p>
              </div>

              <!-- 确认密码 -->
              <div>
                <label for="reg-confirm" class="mb-1.5 block text-sm font-medium text-slate-300">确认密码 *</label>
                <div class="relative">
                  <LockClosedIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="reg-confirm"
                    v-model="confirmPassword"
                    type="password"
                    required
                    autocomplete="new-password"
                    placeholder="再次输入密码"
                    class="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:ring-2"
                    :class="inputClass(confirmError)"
                  />
                </div>
                <p v-if="confirmError" class="mt-1.5 text-xs text-red-400">{{ confirmError }}</p>
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg v-if="loading" class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                {{ loading ? "注册中…" : "注 册" }}
              </button>
            </form>

            <p class="mt-6 text-center text-sm text-slate-400">
              已有账号？
              <RouterLink to="/login" class="font-semibold text-emerald-400 transition hover:text-emerald-300">返回登录 →</RouterLink>
            </p>
          </DialogPanel>
        </TransitionChild>
      </Dialog>
    </TransitionRoot>

    <p class="absolute bottom-6 text-xs text-slate-600">aicoding · L0-L5 全栈 AI 工程</p>
  </div>
</template>
