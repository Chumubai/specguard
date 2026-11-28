import { jsonFail, jsonOk } from "@/lib/http/errors";
import { readJson } from "@/lib/http/request-helpers";
import { llmSettingsBodySchema } from "@/lib/http/schemas";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import {
  clearSettings,
  getSettingsView,
  saveSettings,
} from "@/lib/services/llm-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 读配置：只返回掩码与来源，永远不返回明文 key */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return jsonOk(getSettingsView(getDb().db, user.id));
  } catch (err) {
    return jsonFail(err);
  }
}

/** 保存配置：apiKey 留空表示「沿用已存的 key，只改供应商/模型」 */
export async function PUT(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await readJson(request, llmSettingsBodySchema);
    return jsonOk(saveSettings(getDb().db, user.id, body));
  } catch (err) {
    return jsonFail(err);
  }
}

/** 清除配置：回退到环境变量（或假 provider） */
export async function DELETE(request: Request) {
  try {
    const user = await requireUser(request);
    return jsonOk(clearSettings(getDb().db, user.id));
  } catch (err) {
    return jsonFail(err);
  }
}
