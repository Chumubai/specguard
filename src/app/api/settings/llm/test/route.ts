import { jsonFail, jsonOk } from "@/lib/http/errors";
import { readJson } from "@/lib/http/request-helpers";
import { llmSettingsBodySchema } from "@/lib/http/schemas";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { testConnection } from "@/lib/services/llm-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 测试连接：用表单里当前的值（没保存也能测）发一次最小请求。
 * 失败会转成明确的错误码（llm_auth / llm_billing / llm_timeout / llm_upstream），
 * 而不是让用户等到一次完整审阅失败才发现。
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await readJson(request, llmSettingsBodySchema);
    const result = await testConnection(getDb().db, user.id, body);
    return jsonOk(result);
  } catch (err) {
    return jsonFail(err);
  }
}
