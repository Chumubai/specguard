/**
 * 预设供应商。
 * baseUrl 固定在这里、不接受前端传入 —— 服务端不会代用户请求任意地址（SSRF 面清零）。
 * 模型 ID 只给 DeepSeek 预填（官方文档确认过）；另外两家变动频繁，留给用户填，避免内置一个会过期的名字。
 */

export const LLM_PRESET_IDS = ["deepseek", "siliconflow", "openai"] as const;
export type LlmPresetId = (typeof LLM_PRESET_IDS)[number];

export interface LlmPreset {
  id: LlmPresetId;
  label: string;
  baseUrl: string;
  /** 空字符串表示不预填，由用户输入 */
  defaultModel: string;
  modelPlaceholder: string;
  /** 请求体里允许出现的非标准/易变字段，按供应商开白 */
  request: {
    /** DeepSeek 专有：关掉 thinking，否则延迟和输出 token 都会涨 */
    thinking: boolean;
    /**
     * 是否发 max_tokens。OpenAI 新模型部分要求 max_completion_tokens，
     * 发错会 400，所以这家干脆不发，让服务端用默认值。
     */
    maxTokens: boolean;
  };
}

export const LLM_PRESETS: Record<LlmPresetId, LlmPreset> = {
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-flash",
    modelPlaceholder: "deepseek-flash",
    request: { thinking: true, maxTokens: true },
  },
  siliconflow: {
    id: "siliconflow",
    label: "硅基流动",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "",
    modelPlaceholder: "填服务商文档里的模型 ID",
    request: { thinking: false, maxTokens: true },
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "",
    modelPlaceholder: "填服务商文档里的模型 ID",
    request: { thinking: false, maxTokens: false },
  },
};

export const LLM_PRESET_LIST: LlmPreset[] = LLM_PRESET_IDS.map((id) => LLM_PRESETS[id]);

export function isLlmPresetId(value: unknown): value is LlmPresetId {
  return typeof value === "string" && (LLM_PRESET_IDS as readonly string[]).includes(value);
}
