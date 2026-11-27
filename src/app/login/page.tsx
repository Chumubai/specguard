import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { Card } from "@/components/ui";
import { getUserFromHeaders } from "@/lib/http/guards";

export default async function LoginPage() {
  const user = await getUserFromHeaders(await headers());
  if (user) redirect("/reviews");

  return (
    <div className="mx-auto max-w-sm space-y-4 py-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">登录</h1>
        <p className="text-xs text-stone-500">账号只存在本机数据库，不会同步到任何第三方。</p>
      </div>
      <Card className="p-5">
        <AuthForm mode="login" />
      </Card>
    </div>
  );
}
