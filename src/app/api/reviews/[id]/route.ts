import { ApiError, jsonFail, jsonOk } from "@/lib/http/errors";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { deleteReview, getReviewDetail } from "@/lib/services/reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    const { id } = await params;
    const detail = getReviewDetail(getDb().db, user.id, id);

    return jsonOk({
      review: {
        id: detail.review.id,
        title: detail.review.title,
        status: detail.review.status,
        sourceText: detail.review.sourceText,
        charCount: detail.review.charCount,
        createdAt: detail.review.createdAt,
        updatedAt: detail.review.updatedAt,
      },
      job: detail.job,
      issues: detail.issues,
      blocks: detail.blocks,
      queuePosition: detail.queuePosition,
    });
  } catch (err) {
    return jsonFail(err);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    const { id } = await params;
    if (!id) throw new ApiError("invalid_id", "缺少审阅 id");
    deleteReview(getDb().db, user.id, id);
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonFail(err);
  }
}
