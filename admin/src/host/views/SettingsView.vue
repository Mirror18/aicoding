<script setup lang="ts">
import { ref } from "vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PToggle from "@/shared/primer/PToggle.vue";
import { LAYER_LABELS, useCredentialsStore, useEndpointsStore } from "../stores/env";
import { useUiStore } from "../stores/ui";

const endpointsStore = useEndpointsStore();
const credentialsStore = useCredentialsStore();
const ui = useUiStore();

const savedHint = ref("");
const showTokens = ref(false);
const keys = ["l0", "l1", "l2", "l3", "l4", "l5"];
const allKeys = [...keys, "ops"];

function saveAll() {
  savedHint.value = `已保存到浏览器 LocalStorage（${new Date().toLocaleTimeString()}）`;
  window.setTimeout(() => (savedHint.value = ""), 3000);
}

function resetEndpoints() {
  endpointsStore.reset();
  savedHint.value = "端点已恢复默认值";
}

function resetCredentials() {
  credentialsStore.reset();
  savedHint.value = "凭据已清空";
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="gh-title">端点与凭据配置</h2>
      <p class="gh-subtitle mt-0.5">
        开发模式无统一登录中心：各服务直连地址与 Bearer Token 持久化在浏览器 LocalStorage（Endpoints Store / Credentials Store）
      </p>
    </div>

    <div v-if="savedHint" class="gh-success-box">{{ savedHint }}</div>

    <PCard title="服务端点表（Endpoints Store）" subtitle="默认：L0 :8000 / L1 :8100 / L2 :8200 / L3 :8300 / L4 :8400 / L5 :8500 / ops :8090">
      <template #actions>
        <PButton size="sm" @click="resetEndpoints()">恢复默认</PButton>
      </template>
      <div class="grid gap-3 md:grid-cols-2">
        <PFormField v-for="key in allKeys" :key="key" :label="`${LAYER_LABELS[key]} 地址`">
          <input
            :value="endpointsStore.endpoints[key]"
            class="gh-input gh-mono"
            @input="endpointsStore.setEndpoint(key, ($event.target as HTMLInputElement).value)"
            @change="saveAll()"
          />
        </PFormField>
      </div>
    </PCard>

    <PCard title="密钥凭据池（Credentials Store）" subtitle="请求拦截器自动装配 Authorization: Bearer <token>；L0 无内置鉴权">
      <template #actions>
        <PToggle v-model="showTokens" label="显示明文" />
        <PButton size="sm" @click="resetCredentials()">清空凭据</PButton>
      </template>
      <div class="grid gap-3 md:grid-cols-2">
        <PFormField
          v-for="key in keys"
          :key="key"
          :label="`${key.toUpperCase()} Bearer Token`"
          :hint="key === 'l1' ? 'L1 /admin/* 管理面令牌（admin_token）；未设置时仅 loopback 可访问' : '可选：服务鉴权令牌'"
        >
          <input
            :value="credentialsStore.credentials[key]"
            :type="showTokens ? 'text' : 'password'"
            class="gh-input gh-mono"
            placeholder="Bearer Token（可留空）"
            @input="credentialsStore.setCredential(key, ($event.target as HTMLInputElement).value)"
          />
        </PFormField>
      </div>
    </PCard>

    <PCard title="平台中间件控制台（外链）" subtitle="微服务基础设施原生控制台：Nacos 配置/注册、RabbitMQ 队列、Grafana 指标面板、SeaweedFS Filer">
      <div class="grid gap-3 md:grid-cols-2">
        <a
          v-for="mw in [
            { name: 'Nacos 控制台', url: 'http://127.0.0.1:8858', desc: '服务注册发现与配置中心 (nacos/nacos)' },
            { name: 'RabbitMQ 管理', url: 'http://127.0.0.1:15672', desc: '事件总线 / Outbox 投递队列' },
            { name: 'Grafana', url: 'http://127.0.0.1:3000', desc: '指标面板（Prometheus 数据源）' },
            { name: 'SeaweedFS Filer', url: 'http://127.0.0.1:8888', desc: '对象存储文件浏览器' },
          ]"
          :key="mw.name"
          :href="mw.url"
          target="_blank"
          class="flex items-center justify-between rounded-md border px-3 py-2.5 text-xs transition hover:brightness-110"
          style="border-color: var(--border); background: var(--panel2)"
        >
          <div>
            <div class="font-semibold">{{ mw.name }}</div>
            <div class="text-[10px]" style="color: var(--muted)">{{ mw.desc }}</div>
          </div>
          <span class="gh-mono text-[10px]" style="color: var(--accent)">{{ mw.url }}</span>
        </a>
      </div>
    </PCard>

    <PCard title="界面状态（UI State Store）" subtitle="主题、侧栏折叠、表格密度与 Playground 调试草稿均自动持久化">
      <div class="grid gap-4 md:grid-cols-3">
        <div>
          <div class="gh-label">主题</div>
          <div class="flex items-center gap-2">
            <PButton size="sm" @click="ui.toggleTheme()">
              {{ ui.state.theme === "dark" ? "切换到亮色" : "切换到暗色" }}
            </PButton>
            <span class="gh-badge">{{ ui.state.theme }}</span>
          </div>
        </div>
        <div>
          <div class="gh-label">侧栏折叠</div>
          <PToggle
            :model-value="ui.state.sidebarCollapsed"
            label="折叠"
            @update:model-value="ui.toggleSidebar()"
          />
        </div>
        <div>
          <div class="gh-label">表格密度</div>
          <select v-model="ui.state.tableDensity" class="gh-select" @change="ui.applyTheme()">
            <option value="compact">compact</option>
            <option value="comfortable">comfortable</option>
          </select>
        </div>
      </div>
      <div class="mt-3">
        <div class="gh-label">Playground 草稿</div>
        <pre class="gh-code max-h-40">{{ JSON.stringify(ui.state.playgroundDraft, null, 2) }}</pre>
      </div>
      <div class="mt-3 flex gap-2">
        <PButton size="sm" @click="ui.resetUi()">重置界面状态</PButton>
      </div>
    </PCard>
  </div>
</template>
