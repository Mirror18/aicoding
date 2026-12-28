<script setup lang="ts">
/** 登录页（表现层）：Headless UI + Tailwind，仅调用 authApi，不直接发起网络请求。 */
import { computed, ref } from "vue";
import { useRouter, useRoute } from "vue-router";
import { Dialog, DialogPanel, TransitionChild, TransitionRoot } from "@headlessui/vue";
import { ComputerDesktopIcon, LockClosedIcon, UserIcon, ExclamationTriangleIcon } from "@heroicons/vue/24/outline";
import { authApi } from "../api/auth.api";
import {
  validateLogin,
  passwordStrength,
  STRENGTH_LABELS,
  STRENGTH_COLORS,
  type FieldError,
} from "../domain/auth.entity";

const router = useRouter();
const route = useRoute();

const username = ref((route.query.username as string) || "");
const password = ref("");
const loading = ref(false);
const serverError = ref("");
const fieldErrors = ref<FieldError[]>([]);

const passwordScore = computed(() => passwordStrength(password.value));
const usernameError = computed(() => fieldErrors.value.find((e) => e.field === "username")?.message);
const passwordError = computed(() => fieldErrors.value.find((e) => e.field === "password")?.message);

async function submit() {
  serverError.value = "";
  fieldErrors.value = validateLogin({ username: username.value, password: password.value });
  if (fieldErrors.value.length) return;
  loading.value = true;
  try {
    const session = await authApi.login({ username: username.value, password: password.value });
    // 会话持久化（复用 host 侧同一存储键，保持 RBAC/守卫兼容）
    localStorage.setItem("aicoding.admin.auth.v1", JSON.stringify(session));
    const redirect = (route.query.redirect as string) || "/";
    await router.replace(redirect);
  } catch (err: any) {
    serverError.value = err?.message || "登录失败，请稍后重试";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4">
    <!-- 背景装饰：渐变光晕（GitHub 常见 dark hero 风格） -->
    <div class="pointer-events-none absolute inset-0" aria-hidden="true">
      <div class="absolute -top-40 left-1/2 h-96 w-[36rem] -translate-x-1/2 rounded-full bg-blue-600/20 blur-3xl" />
      <div class="absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-purple-600/10 blur-3xl" />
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
            <!-- 品牌 -->
            <div class="mb-8 text-center">
              <div class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-lg shadow-blue-500/30">
                <ComputerDesktopIcon class="h-7 w-7 text-white" aria-hidden="true" />
              </div>
              <h1 class="text-xl font-bold tracking-tight text-white">aicoding 控制台</h1>
              <p class="mt-1.5 text-sm text-slate-400">自研用户中心 · OIDC 授权码 + PKCE</p>
            </div>

            <!-- 服务端错误 -->
            <div
              v-if="serverError"
              class="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300"
              role="alert"
            >
              <ExclamationTriangleIcon class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ serverError }}</span>
            </div>

            <form class="space-y-5" @submit.prevent="submit">
              <!-- 用户名 -->
              <div>
                <label for="username" class="mb-1.5 block text-sm font-medium text-slate-300">用户名</label>
                <div class="relative">
                  <UserIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="username"
                    v-model="username"
                    type="text"
                    required
                    autocomplete="username"
                    autofocus
                    placeholder="如 admin"
                    class="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:ring-2"
                    :class="
                      usernameError
                        ? 'border-red-500/50 bg-slate-800/80 focus:border-red-500 focus:ring-red-500/30'
                        : 'border-slate-700 bg-slate-800/80 focus:border-blue-500 focus:ring-blue-500/30'
                    "
                  />
                </div>
                <p v-if="usernameError" class="mt-1.5 text-xs text-red-400">{{ usernameError }}</p>
              </div>

              <!-- 密码 -->
              <div>
                <label for="password" class="mb-1.5 block text-sm font-medium text-slate-300">密码</label>
                <div class="relative">
                  <LockClosedIcon class="pointer-events-none absolute left-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                  <input
                    id="password"
                    v-model="password"
                    type="password"
                    required
                    autocomplete="current-password"
                    placeholder="••••••••"
                    class="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:ring-2"
                    :class="
                      passwordError
                        ? 'border-red-500/50 bg-slate-800/80 focus:border-red-500 focus:ring-red-500/30'
                        : 'border-slate-700 bg-slate-800/80 focus:border-blue-500 focus:ring-blue-500/30'
                    "
                  />
                </div>
                <p v-if="passwordError" class="mt-1.5 text-xs text-red-400">{{ passwordError }}</p>
                <!-- 密码强度条（登录页弱提示，注册页更有意义） -->
                <div v-if="password" class="mt-2 flex items-center gap-2">
                  <div class="flex h-1 flex-1 gap-1 overflow-hidden rounded-full">
                    <div v-for="i in 3" :key="i" class="h-full flex-1 rounded-full transition-colors" :class="i <= passwordScore ? STRENGTH_COLORS[passwordScore] : 'bg-slate-700'" />
                  </div>
                  <span class="w-8 text-right text-[10px] text-slate-500">{{ STRENGTH_LABELS[passwordScore] }}</span>
                </div>
              </div>

              <button
                type="submit"
                :disabled="loading"
                class="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg v-if="loading" class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                {{ loading ? "登录中…" : "登 录" }}
              </button>
            </form>

            <p class="mt-6 text-center text-sm text-slate-400">
              还没有账号？
              <RouterLink to="/register" class="font-semibold text-blue-400 transition hover:text-blue-300">立即注册 →</RouterLink>
            </p>
          </DialogPanel>
        </TransitionChild>
      </Dialog>
    </TransitionRoot>

    <p class="absolute bottom-6 text-xs text-slate-600">aicoding · L0-L5 全栈 AI 工程</p>
  </div>
</template>
