/** OIDC 授权码 + PKCE 登录辅助（auth-service）。 */
const KEY = "aicoding.admin.auth.v1";

export interface AuthState {
  access_token: string;
  refresh_token?: string;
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
  return persist(data);
}

function persist(data: any): AuthState {
  const state: AuthState = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    username: data.username,
    tenant_id: data.tenant_id,
    roles: data.roles || [],
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
  };
  saveAuth(state);
  return state;
}

/** 刷新令牌（auth-service /api/refresh，refresh 单次轮换）：成功返回新 AuthState，失败抛错并清登录态。 */
export async function refreshAuth(): Promise<AuthState | null> {
  const auth = loadAuth();
  if (!auth?.refresh_token) return null;
  try {
    const res = await fetch(`${gatewayBase()}/auth/api/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: auth.refresh_token }),
    });
    if (!res.ok) {
      clearAuth();
      return null;
    }
    return persist(await res.json());
  } catch {
    return null;
  }
}

/** 取一个尽量新的 access token：距过期不足 60s 时先尝试静默刷新。 */
export async function getAccessToken(): Promise<string> {
  let auth = loadAuth();
  if (!auth) return "";
  if (auth.expires_at - Date.now() < 60_000 && auth.refresh_token) {
    auth = (await refreshAuth()) || auth;
  }
  return auth?.access_token || "";
}

/** 带 Bearer token 的 fetch 封装（审计/Trace 等平台 API）；token 临期自动静默刷新。 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = import.meta.env.VITE_STANDALONE_LAYER ? loadAuth()?.access_token || "" : await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${gatewayBase()}${path}`, { ...init, headers });
}

/** 登出：清除本地凭据、吊销 refresh token 并跳转登录页（带 redirect 回跳）。 */
export function logout(): void {
  const auth = loadAuth();
  if (auth?.refresh_token) {
    void fetch(`${gatewayBase()}/auth/api/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: auth.refresh_token, username: auth.username }),
    }).catch(() => {});
  }
  clearAuth();
  window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
}

/** 取当前登录角色集合；standalone 模式视为全角色（本地直连调试不受 RBAC 限制）。 */
export function currentRoles(): string[] {
  if (import.meta.env.VITE_STANDALONE_LAYER) return ["admin", "operator", "user", "service"];
  const auth = loadAuth();
  return auth?.roles || [];
}

/** 是否持有任一所需角色（未声明 roles 的资源默认放行）。 */
export function hasAnyRole(required?: string[]): boolean {
  if (!required || required.length === 0) return true;
  const roles = currentRoles();
  return required.some((r) => roles.includes(r));
}
