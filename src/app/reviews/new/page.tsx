import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NewReviewForm } from "@/components/new-review-form";
import { Card } from "@/components/ui";
import { getUserFromHeaders } from "@/lib/http/guards";

export default async function NewReviewPage() {
  const user = await getUserFromHeaders(await headers());
  if (!user) redirect("/login");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">新建审阅</h1>
        <p className="text-xs text-stone-500">
          首版只收纯文本 / Markdown。提交前会校验空值、长度与字符数。
        </p>
      </div>
      <Card className="p-5">
        <NewReviewForm />
      </Card>
    </div>
  );
}
