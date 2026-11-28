"use client";

import { useState } from "react";
import { Badge, Button, Card, Input } from "@/components/ui";
import {
  LLM_PRESETS,
  LLM_PRESET_LIST,
  isLlmPresetId,
  type LlmPresetId,
} from "@/lib/domain/llm-presets";
import type { LlmSettingsDTO } from "@/lib/dto";
import { cn, formatDateTime } from "@/lib/utils";

const SOURCE_LABEL: Record<LlmSettingsDTO["source"], string> = {
  user: "用户配置",
  env: "环境变量",
  fake: "假 provider",
};

const SOURCE_TONE: Record<LlmSettingsDTO["source"], "green" | "blue" | "amber"> = {
  user: "green",
  env: "blue",
  fake: "amber",
};

export function LlmSettingsForm({ initial }: { initial: LlmSettingsDTO }) {
  const initialPreset: LlmPresetId =
    initial.preset && isLlmPresetId(initial.preset) ? initial.preset : "deepseek";

  const [view, setView] = useState<LlmSettingsDTO>(initial);
  const [preset, setPreset] = useState<LlmPresetId>(initialPreset);
  const [model, setModel] = useState(initial.model ?? LLM_PRESETS[initialPreset].defaultModel);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState<null | "save" | "test" | "clear">(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const presetDef = LLM_PRESETS[preset];
  const canSubmit = Boolean(model.trim()) && (Boolean(apiKey.trim()) || view.configured);

  function changePreset(next: LlmPresetId) {
    const previousDefault = LLM_PRESETS[preset].defaultModel;
    setPreset(next);
    // 只在「没填过」或「还是上一个预设的默认值」时替换，避免覆盖用户手写的模型名
    if (!model.trim() || model === previousDefault) {
      setModel(LLM_PRESETS[next].defaultModel);
    }
    setMessage(null);
  }

  async function request<T>(
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ data?: T; error?: string }> {
    const res = await fetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as {
      data?: T;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { error: json.error?.message ?? `请求失败（${res.status}）` };
    }
    return { data: json.data };
  }

  async function save() {
    setBusy("save");
    setMessage(null);
    try {
      const { data, error } = await request<LlmSettingsDTO>("PUT", "/api/settings/llm", {
        preset,
        model: model.trim(),
        apiKey: apiKey.trim() || null,
      });
      if (error || !data) {
        setMessage({ kind: "error", text: error ?? "保存失败" });
        return;
      }
      setView(data);
      setApiKey("");
      setMessage({ kind: "ok", text: "已保存，下一次审阅会用这份配置" });
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setMessage(null);
    try {
      const { data, error } = await request<{
        latencyMs: number;
        message: string;
        model: string;
      }>("POST", "/api/settings/llm/test", {
        preset,
        model: model.trim(),
        apiKey: apiKey.trim() || null,
      });
      if (error || !data) {
        setMessage({ kind: "error", text: error ?? "测试失败" });
        return;
      }
      setMessage({
        kind: "ok",
        text: `测试通过：${data.message}（${data.latencyMs}ms，模型 ${data.model}）`,
      });
    } finally {
      setBusy(null);
    }
  }

  async function clear() {
    if (!window.confirm("清除后将回退到环境变量（或假 provider），确定？")) return;
    setBusy("clear");
    setMessage(null);
    try {
      const { data, error } = await request<LlmSettingsDTO>("DELETE", "/api/settings/llm");
      if (error || !data) {
        setMessage({ kind: "error", text: error ?? "清除失败" });
        return;
      }
      setView(data);
      setApiKey("");
      setMessage({ kind: "ok", text: "已清除用户配置" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-stone-700">当前生效</span>
          <Badge tone={SOURCE_TONE[view.source]}>{SOURCE_LABEL[view.source]}</Badge>
          {view.decryptError ? <Badge tone="red">密钥无法解密</Badge> : null}
        </div>
        <p className="text-xs text-stone-500">
          来源标签：<code className="rounded bg-stone-100 px-1">{view.descriptor}</code>
          {view.configured && view.updatedAt
            ? ` · 更新于 ${formatDateTime(view.updatedAt)}`
            : ""}
        </p>
        {view.keyHint ? (
          <p className="text-xs text-stone-500">
            已保存的 Key：<code className="rounded bg-stone-100 px-1">{view.keyHint}</code>
          </p>
        ) : null}
        {view.warning ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
            {view.warning}
          </p>
        ) : null}
      </Card>

      <Card className="space-y-4 p-4">
        <div className="space-y-1.5">
          <label htmlFor="preset" className="text-sm font-medium text-stone-700">
            供应商
          </label>
          <select
            id="preset"
            value={preset}
            onChange={(e) => changePreset(e.target.value as LlmPresetId)}
            className="h-10 w-full rounded-md border border-stone-300 bg-white px-3 text-sm focus:border-stone-900 focus:outline-none"
          >
            {LLM_PRESET_LIST.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-stone-400">
            请求地址固定为 <code className="rounded bg-stone-100 px-1">{presetDef.baseUrl}</code>
            ，不接受自定义地址
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="model" className="text-sm font-medium text-stone-700">
            模型
          </label>
          <Input
            id="model"
            value={model}
            maxLength={120}
            onChange={(e) => setModel(e.target.value)}
            placeholder={presetDef.modelPlaceholder}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="apiKey" className="text-sm font-medium text-stone-700">
            API Key
          </label>
          <Input
            id="apiKey"
            type="password"
            value={apiKey}
            maxLength={200}
            autoComplete="off"
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={view.keyHint ? `已保存 ${view.keyHint}，留空则不改动` : "粘贴 API Key"}
          />
          <p className="text-xs text-stone-400">
            只加密存本机；接口不会把明文回传给浏览器，也不会写进日志。
          </p>
        </div>

        {message ? (
          <p
            className={cn(
              "rounded-md border px-3 py-2 text-xs leading-5",
              message.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700",
            )}
          >
            {message.text}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={save} disabled={!canSubmit || busy !== null}>
            {busy === "save" ? "保存中…" : "保存"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={test}
            disabled={!canSubmit || busy !== null}
          >
            {busy === "test" ? "测试中…" : "测试连接"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={clear}
            disabled={!view.configured || busy !== null}
          >
            {busy === "clear" ? "清除中…" : "清除用户配置"}
          </Button>
          <span className="text-xs text-stone-400">
            测试连接会用当前表单值发一次最小请求，不消耗一次完整审阅
          </span>
        </div>
      </Card>
    </div>
  );
}
