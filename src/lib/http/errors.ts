/**
 * 统一的接口错误。code 给前端做分支，message 给人看，status 给 HTTP。
 * 原则：不把堆栈、SQL、上游原文暴露给浏览器。
 */

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function jsonOk<T>(data: T, status = 200): Response {
  return Response.json({ data }, { status });
}

export function jsonFail(err: unknown): Response {
  if (err instanceof ApiError) {
    return Response.json(
      { error: { code: err.code, message: err.message } },
      { status: err.status },
    );
  }

  // 未预期错误：日志留全量，响应只给追踪号
  const traceId = crypto.randomUUID().slice(0, 8);
  console.error(`[api] internal error trace=${traceId}`, err);
  return Response.json(
    {
      error: {
        code: "internal",
        message: `服务端异常，已记录（追踪号 ${traceId}）`,
      },
    },
    { status: 500 },
  );
}
