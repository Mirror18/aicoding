import type {
  BackendChannelDto,
  BackendPresetDto,
  ChannelFormViewModel,
  ValidationResult,
} from "./channel.types";
import type { KeyValueEntry } from "@/shared/widgets";

export function createDefaultChannelForm(): ChannelFormViewModel {
  return {
    name: "",
    type: "openai_compat",
    base_url: "",
    api_key: "",
    api_key_env: "",
    models: ["*"],
    modelMapEntries: [],
    priority: 30,
    weight: 1,
    timeout_s: 60,
    price_input_per_1m_usd: 0,
    price_output_per_1m_usd: 0,
    enabled: true,
  };
}

export function dtoToChannelForm(dto: BackendChannelDto): ChannelFormViewModel {
  const modelMapEntries: KeyValueEntry[] = [];
  if (dto.model_map && typeof dto.model_map === "object") {
    for (const [key, value] of Object.entries(dto.model_map)) {
      modelMapEntries.push({
        id: `kv_${Math.random().toString(36).slice(2, 8)}`,
        key,
        value: String(value),
      });
    }
  }

  return {
    name: dto.name || "",
    type: dto.type || "openai_compat",
    base_url: dto.base_url || "",
    api_key: "", // 出于安全，后端不回显完整明文
    api_key_env: dto.api_key_env || "",
    models: Array.isArray(dto.models) ? [...dto.models] : ["*"],
    modelMapEntries,
    priority: dto.priority ?? 30,
    weight: dto.weight ?? 1,
    timeout_s: dto.timeout_s ?? 60,
    price_input_per_1m_usd: dto.price_input_per_1m_usd ?? 0,
    price_output_per_1m_usd: dto.price_output_per_1m_usd ?? 0,
    enabled: Boolean(dto.enabled),
  };
}

export function presetToChannelForm(preset: BackendPresetDto): ChannelFormViewModel {
  const modelMapEntries: KeyValueEntry[] = [];
  if (preset.model_map && typeof preset.model_map === "object") {
    for (const [key, value] of Object.entries(preset.model_map)) {
      modelMapEntries.push({
        id: `kv_${Math.random().toString(36).slice(2, 8)}`,
        key,
        value: String(value),
      });
    }
  }

  return {
    name: preset.name || "",
    type: preset.type || "openai_compat",
    base_url: preset.base_url || "",
    api_key: "",
    api_key_env: preset.api_key_env || "",
    models: Array.isArray(preset.models) ? [...preset.models] : ["*"],
    modelMapEntries,
    priority: preset.priority ?? 30,
    weight: preset.weight ?? 1,
    timeout_s: preset.timeout_s ?? 60,
    price_input_per_1m_usd: preset.price_input_per_1m_usd ?? 0,
    price_output_per_1m_usd: preset.price_output_per_1m_usd ?? 0,
    enabled: preset.enabled ?? true,
  };
}

export function validateChannelForm(
  form: ChannelFormViewModel,
  isEditing: boolean,
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!isEditing && !form.name.trim()) {
    errors.name = "渠道唯一名称不能为空";
  }

  if (!form.base_url.trim()) {
    errors.base_url = "Base URL 不能为空";
  } else if (!/^https?:\/\//i.test(form.base_url.trim())) {
    errors.base_url = "Base URL 必须以 http:// 或 https:// 开头";
  }

  // 校验 modelMapEntries
  const seenKeys = new Set<string>();
  for (const entry of form.modelMapEntries) {
    const k = entry.key.trim();
    if (!k && entry.value.trim()) {
      errors.model_map = "映射项必须填写对外名称 (Key)";
      break;
    }
    if (k && seenKeys.has(k)) {
      errors.model_map = `模型映射包含重复键名: ${k}`;
      break;
    }
    if (k) seenKeys.add(k);
  }

  if (form.priority < 0) {
    errors.priority = "优先级必须大于或等于 0";
  }

  if (form.weight <= 0) {
    errors.weight = "权重必须大于 0";
  }

  const errorKeys = Object.keys(errors);
  return {
    valid: errorKeys.length === 0,
    errors,
    errorSummary: errorKeys.length > 0 ? errors[errorKeys[0]] : undefined,
  };
}

export function channelFormToPayload(
  form: ChannelFormViewModel,
): Record<string, any> {
  const model_map: Record<string, string> = {};
  for (const entry of form.modelMapEntries) {
    const k = entry.key.trim();
    const v = entry.value.trim();
    if (k && v) {
      model_map[k] = v;
    }
  }

  const payload: Record<string, any> = {
    name: form.name.trim(),
    type: form.type,
    base_url: form.base_url.trim(),
    api_key_env: form.api_key_env.trim(),
    models: form.models.filter(Boolean),
    model_map,
    priority: Number(form.priority),
    weight: Number(form.weight),
    timeout_s: Number(form.timeout_s),
    price_input_per_1m_usd: Number(form.price_input_per_1m_usd),
    price_output_per_1m_usd: Number(form.price_output_per_1m_usd),
    enabled: form.enabled,
  };

  if (form.api_key.trim()) {
    payload.api_key = form.api_key.trim();
  }

  return payload;
}
