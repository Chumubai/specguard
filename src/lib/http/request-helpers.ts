import { z } from "zod";
import { ApiError } from "./errors";
import { parseOrThrow } from "./schemas";

/** 读 JSON + 按 schema 校验，失败统一抛 ApiError（而不是裸 Error） */
export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError("invalid_body", "请求体不是合法 JSON");
  }

  try {
    return parseOrThrow(schema, raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : "请求体不合法";
    throw new ApiError("invalid_body", message);
  }
}
