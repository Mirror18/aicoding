/** 用户与角色管理用例层（UseCase）：CRUD、角色编辑与启停。 */
import { onMounted, ref } from "vue";
import { usePlatformApi, errorMessage } from "../api/platform.api";
import { getAccessToken } from "@/shared/auth";

export interface UserRow {
  username: string;
  display_name: string | null;
  tenant_id: string;
  enabled: boolean;
  created_at: string;
  roles: string[];
}

export const ROLE_OPTIONS = ["admin", "operator", "user", "service"];

export function useUserAdmin() {
  const platform = usePlatformApi();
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

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await platform.request<{ items: UserRow[] }>("/auth/api/users", {
        token: await getAccessToken(),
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
      await platform.request("/auth/api/users", {
        method: "POST",
        token: await getAccessToken(),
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
      await platform.request(`/auth/api/users/${encodeURIComponent(row.username)}`, {
        method: "PATCH",
        token: await getAccessToken(),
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
      await platform.request(`/auth/api/users/${encodeURIComponent(editing.value.username)}`, {
        method: "PATCH",
        token: await getAccessToken(),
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
      await platform.request(`/auth/api/users/${encodeURIComponent(row.username)}`, {
        method: "DELETE",
        token: await getAccessToken(),
      });
      await load();
    } catch (err) {
      actionError.value = errorMessage(err);
    }
  }

  onMounted(load);
  return {
    items, loading, error, query, actionError, showCreate, creating, createForm, createRoles,
    editing, editRoles, newPassword, load, createUser, openEdit, toggleEnabled, saveEdit, removeUser,
  };
}
