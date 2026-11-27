import { getAuth } from "../auth";
import { ApiError } from "./errors";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

/** 所有需要登录的接口都从这里拿用户；拿不到就 401，不在业务里散落判断 */
export async function requireUser(request: Request): Promise<SessionUser> {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session?.user) {
    throw new ApiError("unauthorized", "请先登录", 401);
  }

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name ?? session.user.email,
  };
}

/** 页面里用：拿不到返回 null，由页面决定跳登录还是渲染空态 */
export async function getUserFromHeaders(headers: Headers): Promise<SessionUser | null> {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers });

  if (!session?.user) return null;

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name ?? session.user.email,
  };
}
