<script setup lang="ts">
import { onMounted, ref } from "vue";
import { apiRequest, errorMessage } from "@/shared/api/client";
import PBadge from "@/shared/primer/PBadge.vue";
import PButton from "@/shared/primer/PButton.vue";
import PCard from "@/shared/primer/PCard.vue";
import PFormField from "@/shared/primer/PFormField.vue";
import PModal from "@/shared/primer/PModal.vue";
import PTable, { type TableColumn } from "@/shared/primer/PTable.vue";
import { gatewayBase, getAccessToken } from "@/shared/auth";

interface UserRow {
  username: string;
  display_name: string | null;
  tenant_id: string;
  enabled: boolean;
  created_at: string;
  roles: string[];
}

const items = ref<UserRow[]>([]);
const loading = ref(false);
const error = ref("");
const query = ref("");
const actionError = ref("");

const showCreate = ref(false);
const creating = ref(false);
const createForm = ref({ username: "", password: "", display_name: "", tenant_id: "default" });
const createRoles = ref<string[]>(["user"]);

const editing = ref<UserRow | null>(null);
const editRoles = ref<string[]>([]);
const newPassword = ref("");
const ROLE_OPTIONS = ["admin", "operator", "user", "service"];

const columns: TableColumn[] = [
  { key: "username", label: "用户名", width: "160px", mono: true },
  { key: "display_name", label: "显示名", width: "140px" },
  { key: "roles", label: "角色", width: "220px" },
  { key: "tenant_id", label: "租户", width: "120px", mono: true },
  { key: "enabled", label: "状态", width: "90px" },
  { key: "created_at", label: "创建时间", width: "170px", mono: true },
  { key: "actions", label: "操作", width: "150px" },
];

async function auth(): Promise<string> {
  return getAccessToken();
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await apiRequest<{ items: UserRow[] }>(gatewayBase(), "/auth/api/users", {
      token: await auth(),
      query: { q: query.value || undefined },
    });
    items.value = data.items || [];
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function createUser() {
  creating.value = true;
  actionError.value = "";
  try {
    await apiRequest(gatewayBase(), "/auth/api/users", {
      method: "POST",
      token: await auth(),
      body: { ...createForm.value, roles: createRoles.value },
    });
    showCreate.value = false;
    createForm.value = { username: "", password: "", display_name: "", tenant_id: "default" };
    createRoles.value = ["user"];
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  } finally {
    creating.value = false;
  }
}

function openEdit(row: UserRow) {
  editing.value = row;
  editRoles.value = [...(row.roles || [])];
  newPassword.value = "";
}

async function toggleEnabled(row: UserRow) {
  actionError.value = "";
  try {
    await apiRequest(gatewayBase(), `/auth/api/users/${encodeURIComponent(row.username)}`, {
      method: "PATCH",
      token: await auth(),
      body: { enabled: !row.enabled },
    });
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

async function saveEdit() {
  if (!editing.value) return;
  actionError.value = "";
  try {
    const body: Record<string, unknown> = { roles: editRoles.value };
    if (newPassword.value) body.password = newPassword.value;
    await apiRequest(gatewayBase(), `/auth/api/users/${encodeURIComponent(editing.value.username)}`, {
      method: "PATCH",
      token: await auth(),
      body,
    });
    editing.value = null;
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

async function removeUser(row: UserRow) {
  if (!window.confirm(`确认删除用户 ${row.username}？该操作不可恢复。`)) return;
  actionError.value = "";
  try {
    await apiRequest(gatewayBase(), `/auth/api/users/${encodeURIComponent(row.username)}`, {
      method: "DELETE",
      token: await auth(),
    });
    await load();
  } catch (err) {
    actionError.value = errorMessage(err);
  }
}

onMounted(load);
</script>

<template>
  <div class="space-y-4">
    <div>
      <h2 class="gh-title">用户与角色管理</h2>
      <p class="gh-subtitle mt-0.5">
        auth-service 账号全生命周期：创建、角色分配（admin / operator / user / service）、租户归属与启停。所有变更写入审计。
      </p>
    </div>

    <PCard title="用户列表" :subtitle="`共 ${items.length} 个账号`">
      <template #actions>
        <input
          v-model="query"
          class="gh-input gh-mono mr-2"
          style="width: 180px"
          placeholder="按用户名搜索"
          @keydown.enter="load()"
        />
        <PButton size="sm" variant="ghost" @click="load()" :disabled="loading">刷新</PButton>
        <PButton size="sm" variant="primary" @click="showCreate = true">新建用户</PButton>
      </template>

      <p v-if="error" class="gh-error-box">{{ error }}</p>
      <p v-if="actionError" class="gh-error-box">{{ actionError }}</p>

      <PTable :columns="columns" :rows="items" empty-text="暂无用户">
        <template #cell-roles="{ row }">
          <div class="flex flex-wrap gap-1">
            <PBadge v-for="r in row.roles" :key="r" :tone="r === 'admin' ? 'info' : 'neutral'">{{ r }}</PBadge>
          </div>
        </template>
        <template #cell-enabled="{ row }">
          <PBadge :tone="row.enabled ? 'success' : 'danger'">{{ row.enabled ? "启用" : "停用" }}</PBadge>
        </template>
        <template #cell-actions="{ row }">
          <div class="flex gap-1">
            <PButton size="xs" variant="ghost" @click="openEdit(row as any)">角色</PButton>
            <PButton size="xs" variant="ghost" @click="toggleEnabled(row as any)">{{ row.enabled ? "停用" : "启用" }}</PButton>
            <PButton size="xs" variant="ghost" class="text-red-400" @click="removeUser(row as any)">删除</PButton>
          </div>
        </template>
      </PTable>
    </PCard>

    <!-- 新建用户 -->
    <PModal v-model="showCreate" title="新建用户">
      <div class="space-y-3">
        <PFormField label="用户名 *">
          <input v-model="createForm.username" class="gh-input gh-mono" placeholder="如 operator01" />
        </PFormField>
        <PFormField label="初始密码 *" hint="至少 6 位">
          <input v-model="createForm.password" type="password" class="gh-input gh-mono" />
        </PFormField>
        <PFormField label="显示名">
          <input v-model="createForm.display_name" class="gh-input" />
        </PFormField>
        <PFormField label="租户">
          <input v-model="createForm.tenant_id" class="gh-input gh-mono" />
        </PFormField>
        <PFormField label="角色">
          <div class="flex flex-wrap gap-2">
            <label v-for="r in ROLE_OPTIONS" :key="r" class="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" :checked="createRoles.includes(r)" @change="() => {
                if (createRoles.includes(r)) createRoles = createRoles.filter((x) => x !== r);
                else createRoles = [...createRoles, r];
              }" />
              <span class="gh-mono">{{ r }}</span>
            </label>
          </div>
        </PFormField>
        <div class="flex justify-end gap-2 pt-2">
          <PButton size="sm" variant="ghost" @click="showCreate = false">取消</PButton>
          <PButton size="sm" variant="primary" :disabled="creating || !createForm.username || createForm.password.length < 6" @click="createUser()">
            {{ creating ? "创建中…" : "创建" }}
          </PButton>
        </div>
      </div>
    </PModal>

    <!-- 角色编辑 / 密码重置 -->
    <PModal :model-value="!!editing" :title="`编辑用户：${editing?.username || ''}`" @update:model-value="editing = null">
      <div class="space-y-3">
        <PFormField label="角色">
          <div class="flex flex-wrap gap-2">
            <label v-for="r in ROLE_OPTIONS" :key="r" class="flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                :checked="editRoles.includes(r)"
                @change="() => {
                  if (editRoles.includes(r)) editRoles = editRoles.filter((x) => x !== r);
                  else editRoles = [...editRoles, r];
                }"
              />
              <span class="gh-mono">{{ r }}</span>
            </label>
          </div>
        </PFormField>
        <PFormField label="重置密码" hint="留空表示不修改；至少 6 位">
          <input v-model="newPassword" type="password" class="gh-input gh-mono" />
        </PFormField>
        <div class="flex justify-end gap-2 pt-2">
          <PButton size="sm" variant="ghost" @click="editing = null">取消</PButton>
          <PButton size="sm" variant="primary" :disabled="editRoles.length === 0" @click="saveEdit()">保存</PButton>
        </div>
      </div>
    </PModal>
  </div>
</template>
