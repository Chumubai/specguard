import { afterEach, describe, expect, it, vi } from "vitest";
import { splitBlocks } from "../../src/lib/domain/blocks";
import { createDeepseekProvider, createOpenAiCompatibleProvider } from "../../src/lib/llm/deepseek";

const blocks = splitBlocks("这是一段足够长的需求描述，用来测试请求体的构造是否正确。");

function okResponse() {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: '{"issues":[]}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function firstCall(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit] {
  return fetchMock.mock.calls[0] as unknown as [string, RequestInit];
}

afterEach(() => vi.unstubAllGlobals());

describe("provider 请求体", () => {
  it("DeepSeek 审阅请求：thinking 关闭 + JSON 模式 + max_tokens", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);

    await createDeepseekProvider({ apiKey: "sk-test", model: "deepseek-flash" }).review({
      blocks,
    });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");

    const body = JSON.parse(String(init.body));
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.max_tokens).toBe(4_000);
    expect(body.model).toBe("deepseek-flash");
  });

  it("OpenAI 兼容预设不发 thinking / max_tokens（避免 400）", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);

    await createOpenAiCompatibleProvider({
      apiKey: "sk-openai",
      model: "gpt-x",
      baseUrl: "https://api.openai.com/v1",
      sendThinking: false,
      sendMaxTokens: false,
    }).review({ blocks });

    const [url, init] = firstCall(fetchMock);
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(String(init.body));
    expect(body.thinking).toBeUndefined();
    expect(body.max_tokens).toBeUndefined();
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("测试连接只发一条 ping，且 DeepSeek 仍关闭 thinking", async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", fetchMock);

    const result = await createDeepseekProvider({
      apiKey: "sk-test",
      model: "deepseek-flash",
    }).ping();

    expect(result.ok).toBe(true);
    const [, init] = firstCall(fetchMock);
    const body = JSON.parse(String(init.body));
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].content).toBe("ping");
    expect(body.max_tokens).toBe(1);
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(body.response_format).toBeUndefined();
  });
});
