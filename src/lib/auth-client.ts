import { createAuthClient } from "better-auth/react";

/** 浏览器端 auth 客户端：只管登录/注册/退出，业务数据一律走 /api */
export const authClient = createAuthClient();
