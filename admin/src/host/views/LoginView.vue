<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { login } from "@/shared/auth";

const router = useRouter();
const username = ref("admin");
const password = ref("aicoding");
const error = ref("");
const loading = ref(false);

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    await login(username.value, password.value);
    await router.replace("/");
  } catch (e: any) {
    error.value = e?.message || "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-page">
    <form class="login-card" @submit.prevent="submit">
      <h2>aicoding 控制台登录</h2>
      <p class="sub">自研用户中心 · OIDC 授权码 + PKCE</p>
      <label>用户名 <input v-model="username" required autocomplete="username" /></label>
      <label>密码 <input v-model="password" type="password" required autocomplete="current-password" /></label>
      <p v-if="error" class="error">{{ error }}</p>
      <button type="submit" :disabled="loading">{{ loading ? "登录中…" : "登录" }}</button>
    </form>
  </div>
</template>

<style scoped>
.login-page { min-height: 100vh; display: grid; place-items: center; background: #f6f8fa; }
.login-card { width: 340px; padding: 28px; background: #fff; border: 1px solid #d0d7de; border-radius: 8px; display: grid; gap: 14px; }
.login-card h2 { margin: 0; font-size: 18px; }
.sub { margin: 0; color: #656d76; font-size: 12px; }
label { display: grid; gap: 6px; font-size: 13px; }
input { padding: 8px 10px; border: 1px solid #d0d7de; border-radius: 6px; }
button { padding: 9px; background: #0969da; color: #fff; border: 0; border-radius: 6px; cursor: pointer; }
.error { color: #cf222e; font-size: 12px; margin: 0; }
</style>
