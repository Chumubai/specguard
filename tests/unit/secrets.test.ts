import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "../../src/lib/crypto/secrets";

const SECRET_A = "a".repeat(43);
const SECRET_B = "b".repeat(43);

describe("secrets", () => {
  it("加密后能用同一主密钥解回原文", () => {
    const cipher = encryptSecret("sk-live-1234567890", SECRET_A);
    expect(cipher.startsWith("v1.")).toBe(true);
    expect(cipher).not.toContain("sk-live");
    expect(decryptSecret(cipher, SECRET_A)).toBe("sk-live-1234567890");
  });

  it("主密钥不对时返回 null，而不是抛异常", () => {
    const cipher = encryptSecret("sk-live-1234567890", SECRET_A);
    expect(decryptSecret(cipher, SECRET_B)).toBeNull();
  });

  it("密文被篡改时返回 null（GCM 校验失败）", () => {
    const cipher = encryptSecret("sk-live-1234567890", SECRET_A);
    const parts = cipher.split(".");
    // 改最后一个字符，长度不变但内容变了
    const last = parts[3];
    parts[3] = last.slice(0, -1) + (last.endsWith("A") ? "B" : "A");
    expect(decryptSecret(parts.join("."), SECRET_A)).toBeNull();
  });

  it("格式不合法时返回 null", () => {
    expect(decryptSecret("not-a-cipher", SECRET_A)).toBeNull();
    expect(decryptSecret("v2.a.b.c", SECRET_A)).toBeNull();
    expect(decryptSecret("", SECRET_A)).toBeNull();
  });

  it("掩码只保留少量首尾字符", () => {
    expect(maskSecret("sk-test-1234567890abcd")).toBe("sk-****abcd");
    expect(maskSecret("12345678")).toBe("****5678");
    expect(maskSecret("abc")).toBe("****");
  });
});
