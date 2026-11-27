"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        router.push("/");
        router.refresh();
        setPending(false);
      }}
      className="text-sm text-stone-500 hover:text-stone-900 disabled:opacity-50"
    >
      {pending ? "退出中…" : "退出"}
    </button>
  );
}
