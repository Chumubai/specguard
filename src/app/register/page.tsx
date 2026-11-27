import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { Card } from "@/components/ui";
import { getUserFromHeaders } from "@/lib/http/guards";

export default async function RegisterPage() {
  const user = await getUserFromHeaders(await headers());
  if (user) redirect("/reviews");

  return (
    <div className="mx-auto max-w-sm space-y-4 py-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">注册</h1>
        <p className="text-xs text-stone-500">
          本地演示用：邮箱不验证、不发信，注册完直接登录。
        </p>
      </div>
      <Card className="p-5">
        <AuthForm mode="register" />
      </Card>
    </div>
  );
}
