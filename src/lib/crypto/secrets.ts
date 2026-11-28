import crypto from "node:crypto";

/**
 * 用户 LLM Key 的加密存储。
 *
 * 主密钥从 BETTER_AUTH_SECRET 经 HKDF 派生：不新增环境变量，首次运行就能用。
 * 边界必须说清楚：这防的是「数据库文件单独泄露」，防不了「整机被拿走」——
 * 对方同时拿到 data/app.db 和 .env.local 就能解密。真要更强的隔离，得用 KMS/系统密钥链。
 */

const VERSION = "v1";
const HKDF_INFO = "specguard:llm-key:v1";
const ALGO = "aes-256-gcm";

export function deriveKey(authSecret: string): Buffer {
  const derived = crypto.hkdfSync(
    "sha256",
    Buffer.from(authSecret, "utf8"),
    Buffer.alloc(0),
    Buffer.from(HKDF_INFO, "utf8"),
    32,
  );
  return Buffer.from(derived);
}

/** 输出格式：v1.<iv>.<tag>.<ciphertext>，各段 base64url */
export function encryptSecret(plaintext: string, authSecret: string): string {
  const key = deriveKey(authSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * 解密失败返回 null 而不是抛异常：调用方要能区分
 * 「没配」和「配了但解不开（轮换了 BETTER_AUTH_SECRET / 数据被改）」。
 */
export function decryptSecret(payload: string, authSecret: string): string | null {
  try {
    const parts = payload.split(".");
    if (parts.length !== 4 || parts[0] !== VERSION) return null;

    const key = deriveKey(authSecret);
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString("utf8");
  } catch {
    return null;
  }
}

/** 界面展示用：sk-a****3f9c。绝不把明文回传给前端。 */
export function maskSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (trimmed.length <= 4) return "****";
  const last4 = trimmed.slice(-4);
  const prefix = trimmed.length >= 12 ? trimmed.slice(0, 3) : "";
  return `${prefix}****${last4}`;
}
