import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LlmSettingsForm } from "@/components/llm-settings-form";
import { getDb } from "@/lib/db/client";
import { getUserFromHeaders } from "@/lib/http/guards";
import { getSettingsView } from "@/lib/services/llm-settings";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getUserFromHeaders(await headers());
  if (!user) redirect("/login");

  const view = getSettingsView(getDb().db, user.id);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">模型设置</h1>
        <p className="text-xs text-stone-500">
          配置自己的 LLM 凭据。按「用户配置 → 环境变量 → 假 provider」的顺序生效；
          配置存在但不可用时会直接报错，不会静默回退。
        </p>
      </div>

      <LlmSettingsForm initial={view} />

      <p className="text-xs leading-6 text-stone-400">
        Key 以 AES-256-GCM 加密后存在本机数据库，界面只显示掩码；主密钥由{" "}
        <code className="rounded bg-stone-100 px-1">BETTER_AUTH_SECRET</code> 派生。
        如果你只在本机演示，这够用；要让外人访问，请先换掉默认密钥。详见{" "}
        <Link href="/" className="underline underline-offset-2">
          首页
        </Link>{" "}
        与 README。
      </p>
    </div>
  );
}
