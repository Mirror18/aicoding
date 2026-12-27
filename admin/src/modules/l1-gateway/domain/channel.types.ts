import type { KeyValueEntry } from "@/shared/widgets";

export interface BackendChannelDto {
  name: string;
  type: string;
  base_url: string;
  api_key?: string;
  api_key_env?: string;
  models: string[];
  model_map?: Record<string, string>;
  priority: number;
  weight: number;
  timeout_s: number;
  price_input_per_1m_usd: number;
  price_output_per_1m_usd: number;
  enabled: boolean;
  cooling_down?: boolean;
}

export interface BackendPresetDto {
  preset_id: string;
  label: string;
  name: string;
  type: string;
  base_url: string;
  api_key_env?: string;
  models?: string[];
  model_map?: Record<string, string>;
  priority?: number;
  weight?: number;
  timeout_s?: number;
  price_input_per_1m_usd?: number;
  price_output_per_1m_usd?: number;
  enabled?: boolean;
  notes?: string;
}

export interface ChannelFormViewModel {
  name: string;
  type: string;
  base_url: string;
  api_key: string;
  api_key_env: string;
  models: string[];
  modelMapEntries: KeyValueEntry[];
  priority: number;
  weight: number;
  timeout_s: number;
  price_input_per_1m_usd: number;
  price_output_per_1m_usd: number;
  enabled: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  errorSummary?: string;
}
