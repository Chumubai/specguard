import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string; email: string; name?: string | null } },
}));

vi.mock("../../src/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => state.session,
    },
  }),
}));

import { requireUser } from "../../src/lib/http/guards";

describe("接口鉴权守卫", () => {
  it("没有 session 时抛 401 unauthorized", async () => {
    state.session = null;

    await expect(
      requireUser(new Request("http://localhost/api/reviews")),
    ).rejects.toMatchObject({ code: "unauthorized", status: 401 });
  });

  it("有 session 时返回规整后的用户", async () => {
    state.session = { user: { id: "u1", email: "a@example.com", name: "Alice" } };

    await expect(requireUser(new Request("http://localhost/api/reviews"))).resolves.toEqual({
      id: "u1",
      email: "a@example.com",
      name: "Alice",
    });
  });

  it("name 缺失时回退到邮箱", async () => {
    state.session = { user: { id: "u2", email: "b@example.com", name: null } };

    await expect(requireUser(new Request("http://localhost"))).resolves.toMatchObject({
      id: "u2",
      name: "b@example.com",
    });
  });
});
