import { jsonFail, jsonOk } from "@/lib/http/errors";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { currentModelLabel } from "@/lib/llm";
import { startReview } from "@/lib/services/reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** 开始审阅 / 失败后重试。幂等：已有活动任务时返回那一条，不新建。 */
export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    const { id } = await params;

    const { job, duplicate } = startReview(getDb().db, user.id, id, {
      model: currentModelLabel(),
    });

    return jsonOk(
      {
        jobId: job.id,
        status: job.status,
        runNo: job.runNo,
        duplicate,
      },
      duplicate ? 200 : 202,
    );
  } catch (err) {
    return jsonFail(err);
  }
}
