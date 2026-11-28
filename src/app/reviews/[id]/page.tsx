import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ReviewDetail } from "@/components/review-detail";
import { getDb } from "@/lib/db/client";
import { toIssueDTO, toJobDTO, toReviewDTO, type ReviewDetailDTO } from "@/lib/dto";
import { getUserFromHeaders } from "@/lib/http/guards";
import { getReviewDetail } from "@/lib/services/reviews";

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const user = await getUserFromHeaders(await headers());
  if (!user) redirect("/login");

  const { id } = await params;
  const sp = await searchParams;
  const notice = typeof sp.notice === "string" ? sp.notice : null;

  let detail: ReviewDetailDTO;
  try {
    const raw = getReviewDetail(getDb().db, user.id, id);
    detail = {
      review: toReviewDTO(raw.review),
      job: toJobDTO(raw.job),
      issues: raw.issues.map(toIssueDTO),
      blocks: raw.blocks,
      queuePosition: raw.queuePosition,
    };
  } catch {
    // 不存在或不属于当前用户，一律 404：不暴露"这个 id 存在但不是你的"
    notFound();
  }

  return <ReviewDetail initial={detail} initialNotice={notice} />;
}
