import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import "./globals.css";
import { LogoutButton } from "@/components/logout-button";
import { getUserFromHeaders } from "@/lib/http/guards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SpecGuard · 需求审阅工作台",
  description: "用模型在评审前找出需求文档里的模糊、冲突和缺失验收标准，每条问题都能定位回原文。",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getUserFromHeaders(await headers());

  return (
    <html lang="zh-CN">
      <body className="min-h-screen">
        <header className="sticky top-0 z-10 border-b border-stone-200 bg-stone-50/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-base font-semibold tracking-tight">SpecGuard</span>
              <span className="hidden text-xs text-stone-400 sm:inline">需求审阅工作台</span>
            </Link>

            <nav className="flex items-center gap-4 text-sm text-stone-600">
              <Link href="/demo" className="hover:text-stone-900">
                示例
              </Link>
              {user ? (
                <>
                  <Link href="/reviews" className="hover:text-stone-900">
                    我的审阅
                  </Link>
                  <Link href="/reviews/new" className="hover:text-stone-900">
                    新建
                  </Link>
                  <Link href="/settings" className="hover:text-stone-900">
                    设置
                  </Link>
                  <span className="hidden max-w-[14rem] truncate text-xs text-stone-400 sm:inline">
                    {user.email}
                  </span>
                  <LogoutButton />
                </>
              ) : (
                <>
                  <Link href="/login" className="hover:text-stone-900">
                    登录
                  </Link>
                  <Link
                    href="/register"
                    className="rounded-md bg-stone-900 px-3 py-1.5 text-white hover:bg-stone-800"
                  >
                    注册
                  </Link>
                </>
              )}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>

        <footer className="mx-auto max-w-6xl px-4 pb-10 pt-4 text-xs text-stone-400">
          本地演示项目 · 模型输出需人工复核 · 数据只存在本机 data/app.db
        </footer>
      </body>
    </html>
  );
}
