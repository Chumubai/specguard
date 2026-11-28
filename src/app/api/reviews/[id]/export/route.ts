import { ApiError, jsonFail } from "@/lib/http/errors";
import { buildExportFilename } from "@/lib/domain/filename";
import { requireUser } from "@/lib/http/guards";
import { getDb } from "@/lib/db/client";
import { listIssuesForReview } from "@/lib/repos/issues";
import { getReviewForUser } from "@/lib/repos/reviews";
import { buildMarkdownReport } from "@/lib/services/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireUser(request);
    const { id } = await params;

    const db = getDb().db;
    const review = getReviewForUser(db, user.id, id);
    if (!review) throw new ApiError("not_found", "审阅不存在", 404);

    const issues = listIssuesForReview(db, review.id);
    const markdown = buildMarkdownReport(review, issues);

    const filename = buildExportFilename(review.title, Date.now());

    return new Response(markdown, {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "content-disposition": `attachment; filename="review.md"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return jsonFail(err);
  }
}
