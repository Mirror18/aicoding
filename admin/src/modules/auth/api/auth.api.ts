/** Auth API 层（基础设施适配器）：对接 auth-service 登录/注册/刷新/登出（经网关 /auth/**）。 */

import { apiRequest } from "@/shared/api/client";
import { gatewayBase } from "@/shared/auth";
import type { AuthSession, LoginCredentials, RegisterPayload } from "../domain/auth.entity";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
  username: string;
  tenant_id: string;
  roles: string[];
}

function toSession(data: TokenResponse): AuthSession {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    username: data.username,
    tenant_id: data.tenant_id,
    roles: data.roles || [],
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
  };
}

export const authApi = {
  /** 账号密码登录，成功返回会话。 */
  async login(input: LoginCredentials): Promise<AuthSession> {
    const data = await apiRequest<TokenResponse>(gatewayBase(), "/auth/api/login", {
      method: "POST",
      body: { username: input.username.trim(), password: input.password },
      timeoutMs: 15000,
    });
    return toSession(data);
  },

  /** 自助注册（首个用户自动 admin）。返回角色信息。 */
  async register(input: RegisterPayload): Promise<{ role: string; first_user: boolean; message: string }> {
    return apiRequest(gatewayBase(), "/auth/api/register", {
      method: "POST",
      body: {
        username: input.username.trim(),
        password: input.password,
        display_name: input.display_name?.trim() || input.username.trim(),
      },
      timeoutMs: 15000,
    });
  },

  /** 登出（吊销 refresh token；静默失败不阻塞前端跳转）。 */
  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    try {
      await apiRequest(gatewayBase(), "/auth/api/logout", {
        method: "POST",
        body: { refresh_token: refreshToken },
        timeoutMs: 5000,
      });
    } catch {
      /* 吊销失败不阻塞登出 */
    }
  },
};
