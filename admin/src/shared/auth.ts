/** OIDC 授权码 + PKCE 登录辅助（auth-service）。 */
const KEY = "aicoding.admin.auth.v1";

export interface AuthState {
  access_token: string;
  username: string;
  tenant_id: string;
  roles: string[];
  expires_at: number;
}

export function gatewayBase(): string {
  return (import.meta.env.VITE_GATEWAY_URL as string | undefined) || "http://127.0.0.1:18088";
}

export function loadAuth(): AuthState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const state = JSON.parse(raw) as AuthState;
    if (state.expires_at && state.expires_at < Date.now()) return null;
    return state;
  } catch {
    return null;
  }
}

export function saveAuth(state: AuthState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function clearAuth(): void {
  localStorage.removeItem(KEY);
}

/** 账号密码登录（auth-service /api/login，经网关 /auth/api/login）。 */
export async function login(username: string, password: string): Promise<AuthState> {
  const res = await fetch(`${gatewayBase()}/auth/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`登录失败: ${res.status}`);
  const data = await res.json();
  const state: AuthState = {
    access_token: data.access_token,
    username: data.username,
    tenant_id: data.tenant_id,
    roles: data.roles || [],
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
  };
  saveAuth(state);
  return state;
}

/** 带 Bearer token 的 fetch 封装（审计/Trace 等平台 API）。 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const auth = loadAuth();
  const headers = new Headers(init.headers);
  if (auth?.access_token) headers.set("Authorization", `Bearer ${auth.access_token}`);
  return fetch(`${gatewayBase()}${path}`, { ...init, headers });
}
