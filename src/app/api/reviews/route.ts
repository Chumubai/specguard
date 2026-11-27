import { ApiError, jsonFail, jsonOk } from "@/lib/http/errors";
import { readJson } from "@/lib/http/request-helpers";
import { createReviewBodySchema } from "@/lib/http/schemas";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { createReview, listReviews } from "@/lib/services/reviews";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 50) : 20;
    const cursorRaw = url.searchParams.get("cursor");
    const cursor = cursorRaw ? Number(cursorRaw) : undefined;

    if (cursor !== undefined && !Number.isFinite(cursor)) {
      throw new ApiError("invalid_cursor", "cursor 不是合法数字");
    }

    const result = listReviews(getDb().db, user.id, { limit, cursor });
    return jsonOk(result);
  } catch (err) {
    return jsonFail(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await readJson(request, createReviewBodySchema);

    const { review, duplicate } = createReview(getDb().db, user, {
      title: body.title,
      sourceText: body.sourceText,
    });

    return jsonOk(
      { id: review.id, status: review.status, duplicate },
      duplicate ? 200 : 201,
    );
  } catch (err) {
    return jsonFail(err);
  }
}
