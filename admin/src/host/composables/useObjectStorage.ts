/** 对象存储用例层（UseCase）：列表、上传、下载、预签名与删除。 */
import { onMounted, ref } from "vue";
import { usePlatformApi, errorMessage } from "../api/platform.api";
import { getAccessToken } from "@/shared/auth";

export interface ObjectRow {
  bucket: string;
  object_key: string;
  tenant_id: string;
  content_type: string;
  size_bytes: number;
  s3_url: string;
  created_at: string;
}

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function useObjectStorage() {
  const platform = usePlatformApi();
  const items = ref<ObjectRow[]>([]);
  const loading = ref(false);
  const error = ref("");
  const actionError = ref("");
  const tenant = ref("default");
  const uploadPath = ref("");
  const fileInput = ref<HTMLInputElement | null>(null);
  const uploading = ref(false);
  const copiedKey = ref("");

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      const data = await platform.request<{ items: ObjectRow[] }>("/api/storage/objects", {
        token: await getAccessToken(),
        query: { tenant: tenant.value || "default" },
      });
      items.value = data.items || [];
    } catch (err) {
      error.value = errorMessage(err);
    } finally {
      loading.value = false;
    }
  }

  async function upload(file: File) {
    uploading.value = true;
    actionError.value = "";
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("tenant", tenant.value || "default");
      if (uploadPath.value) form.append("path", uploadPath.value);
      const resp = await platform.upload("/api/storage/objects", form);
      if (!resp.ok) throw new Error(`上传失败: HTTP ${resp.status} ${await resp.text()}`);
      await load();
    } catch (err) {
      actionError.value = errorMessage(err);
    } finally {
      uploading.value = false;
      if (fileInput.value) fileInput.value.value = "";
    }
  }

  function onFileChange(e: Event) {
    const files = (e.target as HTMLInputElement).files;
    if (files && files[0]) void upload(files[0]);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) void upload(file);
  }

  async function download(row: ObjectRow) {
    actionError.value = "";
    try {
      const resp = await platform.authGet(`/api/storage/objects/${row.bucket}/${row.object_key}`);
      if (!resp.ok) throw new Error(`下载失败: HTTP ${resp.status}`);
      const blob = await resp.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = row.object_key.split("-").slice(1).join("-") || row.object_key;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      actionError.value = errorMessage(err);
    }
  }

  async function presign(row: ObjectRow) {
    actionError.value = "";
    try {
      const data = await platform.request<{ url?: string; presigned?: string }>("/api/storage/presign", {
        token: await getAccessToken(),
        query: { key: row.object_key, method: "GET" },
      });
      await navigator.clipboard.writeText(data.url || data.presigned || "");
      copiedKey.value = row.object_key;
      window.setTimeout(() => (copiedKey.value = ""), 2000);
    } catch (err) {
      actionError.value = errorMessage(err);
    }
  }

  async function remove(row: ObjectRow) {
    if (!window.confirm(`确认删除对象 ${row.object_key}？`)) return;
    actionError.value = "";
    try {
      await platform.request(`/api/storage/objects/${row.bucket}/${row.object_key}`, {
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
    items, loading, error, actionError, tenant, uploadPath, fileInput, uploading, copiedKey,
    load, onFileChange, onDrop, download, presign, remove,
  };
}
