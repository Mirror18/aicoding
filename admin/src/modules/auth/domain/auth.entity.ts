/** 认证领域层（纯 TS，零框架依赖）：登录/注册/刷新表单校验规则与类型。 */

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface RegisterPayload {
  username: string;
  password: string;
  confirmPassword: string;
  display_name?: string;
}

/** 认证会话（持久化到 LocalStorage 的最小集合）。 */
export interface AuthSession {
  access_token: string;
  refresh_token?: string;
  username: string;
  tenant_id: string;
  roles: string[];
  expires_at: number;
}

export interface FieldError {
  field: "username" | "password" | "confirmPassword" | "display_name";
  message: string;
}

export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]{2,64}$/;

/** 登录表单校验：返回字段级错误列表（空数组 = 通过）。 */
export function validateLogin(input: LoginCredentials): FieldError[] {
  const errors: FieldError[] = [];
  if (!input.username.trim()) errors.push({ field: "username", message: "请输入用户名" });
  if (!input.password) errors.push({ field: "password", message: "请输入密码" });
  return errors;
}

/** 注册表单校验：用户名规则、密码强度、两次一致。 */
export function validateRegister(input: RegisterPayload): FieldError[] {
  const errors: FieldError[] = [];
  if (!USERNAME_PATTERN.test(input.username.trim())) {
    errors.push({ field: "username", message: "用户名需 2-64 位字母数字或 _.-" });
  }
  if (input.password.length < 6) {
    errors.push({ field: "password", message: "密码至少 6 位" });
  } else if (input.password.length > 128) {
    errors.push({ field: "password", message: "密码过长（最多 128 位）" });
  }
  if (input.confirmPassword !== input.password) {
    errors.push({ field: "confirmPassword", message: "两次输入的密码不一致" });
  }
  if (input.display_name && input.display_name.length > 64) {
    errors.push({ field: "display_name", message: "显示名最多 64 字符" });
  }
  return errors;
}

/** 密码强度评估（0-3）：长度 + 字符多样性，用于实时强度条。 */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 6) score++;
  if (password.length >= 10 && /[A-Z]/.test(password) === /[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password) && /[^a-zA-Z0-9]/.test(password)) score++;
  return Math.min(score, 3) as 0 | 1 | 2 | 3;
}

export const STRENGTH_LABELS = ["过短", "弱", "中", "强"] as const;
export const STRENGTH_COLORS = ["bg-red-500", "bg-orange-500", "bg-yellow-500", "bg-emerald-500"] as const;
