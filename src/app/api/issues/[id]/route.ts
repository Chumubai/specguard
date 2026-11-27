import { jsonFail, jsonOk } from "@/lib/http/errors";
import { readJson } from "@/lib/http/request-helpers";
import { updateIssueBodySchema } from "@/lib/http/schemas";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { updateIssue } from "@/lib/services/reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 人工反馈：保留 / 忽略 / 改备注。归属校验在 service 里，越权一律 404。 */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    const { id } = await params;
    const body = await readJson(request, updateIssueBodySchema);

    const issue = updateIssue(getDb().db, user.id, id, {
      decision: body.decision,
      note: body.note,
    });

    return jsonOk({
      id: issue.id,
      decision: issue.decision,
      note: issue.note,
      decidedAt: issue.decidedAt,
    });
  } catch (err) {
    return jsonFail(err);
  }
}
