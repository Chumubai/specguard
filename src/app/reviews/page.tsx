import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui";
import { getDb } from "@/lib/db/client";
import { getUserFromHeaders } from "@/lib/http/guards";
import { listReviews } from "@/lib/services/reviews";
import { formatRelative } from "@/lib/utils";

export default async function ReviewsPage() {
  const user = await getUserFromHeaders(await headers());
  if (!user) redirect("/login");

  const { items } = listReviews(getDb().db, user.id, { limit: 50 });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">我的审阅</h1>
          <p className="text-xs text-stone-500">{items.length} 份文档</p>
        </div>
        <Link
          href="/reviews/new"
          className="inline-flex h-9 items-center rounded-md bg-stone-900 px-3 text-sm font-medium text-white hover:bg-stone-800"
        >
          新建审阅
        </Link>
      </div>

      {items.length === 0 ? (
        <Card className="space-y-3 px-6 py-12 text-center">
          <p className="text-sm font-medium text-stone-700">还没有审阅记录</p>
          <p className="text-xs text-stone-500">
            粘贴一段需求文档，30 秒左右就能看到第一份问题清单。
          </p>
          <Link
            href="/reviews/new"
            className="inline-flex h-9 items-center rounded-md bg-stone-900 px-3 text-sm font-medium text-white hover:bg-stone-800"
          >
            创建第一份审阅
          </Link>
        </Card>
      ) : (
        <ul className="space-y-2">
          {items.map((review) => (
            <li key={review.id}>
              <Link
                href={`/reviews/${review.id}`}
                className="flex items-center justify-between gap-4 rounded-lg border border-stone-200 bg-white px-4 py-3 transition-colors hover:border-stone-300 hover:bg-stone-50"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-medium text-stone-800">{review.title}</p>
                  <p className="text-xs text-stone-400">
                    {review.charCount} 字 · 更新于 {formatRelative(review.updatedAt)}
                  </p>
                </div>
                <StatusBadge status={review.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
