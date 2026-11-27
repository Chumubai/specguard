"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button, Input } from "@/components/ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const isRegister = mode === "register";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      const result = isRegister
        ? await authClient.signUp.email({
            email,
            password,
            name: name.trim() || email.split("@")[0],
          })
        : await authClient.signIn.email({ email, password });

      if (result.error) {
        setError(result.error.message ?? "操作失败，请检查邮箱与密码");
        setPending(false);
        return;
      }

      router.push("/reviews");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "网络异常，请重试");
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {isRegister ? (
        <div className="space-y-1.5">
          <label htmlFor="name" className="text-sm font-medium text-stone-700">
            昵称（可选）
          </label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="演示用户"
            autoComplete="nickname"
          />
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium text-stone-700">
          邮箱
        </label>
        <Input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="password" className="text-sm font-medium text-stone-700">
          密码
        </label>
        <Input
          id="password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="至少 8 位"
          autoComplete={isRegister ? "new-password" : "current-password"}
        />
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "处理中…" : isRegister ? "注册并登录" : "登录"}
      </Button>

      <p className="text-center text-xs text-stone-500">
        {isRegister ? (
          <>
            已有账号？{" "}
            <Link href="/login" className="underline underline-offset-2">
              去登录
            </Link>
          </>
        ) : (
          <>
            还没有账号？{" "}
            <Link href="/register" className="underline underline-offset-2">
              注册
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
