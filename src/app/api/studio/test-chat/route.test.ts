import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/chat-context", () => ({
  buildWidgetAnswerContext: vi.fn(),
  widgetModelFromEnvironment: vi.fn(() => "gpt-4o-mini"),
}));

const origin = "https://dashboard.test";
const query = vi.fn();

function request(message: unknown, options: { origin?: string; contentType?: string; body?: string } = {}) {
  return new Request(`${origin}/api/studio/test-chat`, {
    method: "POST",
    headers: {
      Host: "dashboard.test",
      Origin: options.origin ?? origin,
      "Content-Type": options.contentType ?? "application/json",
    },
    body: options.body ?? JSON.stringify({ message }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OPENAI_API_KEY", "test-provider-key");
  vi.mocked(getSession).mockResolvedValue({ workspaceId: "ws-1", userId: "user-1", role: "owner" } as never);
  query.mockResolvedValue([{
    id: "ws-1",
    name: "Aureum",
    widget_bot_name: "Concierge",
    widget_system_prompt: "Live instructions",
  }]);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(widgetModelFromEnvironment).mockReturnValue("gpt-4o-mini");
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({
    systemPrompt: "Live instructions plus workspace facts",
    promptSource: "custom",
    knowledge: { status: "matched", matchedChunks: 2 },
    factIds: ["fact.chunk.test"],
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    choices: [{ message: { content: "Aureum is near the Ring Road Interchange." } }],
  }), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("isolated Test Lab widget preview", () => {
  it("uses only the signed-in workspace and live answer context without writing a conversation", async () => {
    const response = await POST(request("Where is Aureum?"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toMatchObject({
      mode: "widget_preview",
      reply: "Aureum is near the Ring Road Interchange.",
      model: "gpt-4o-mini",
      promptSource: "custom",
      knowledge: { status: "matched", matchedChunks: 2 },
    });
    expect(body.elapsedMs).toEqual(expect.any(Number));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("WHERE id = $1"), ["ws-1"]);
    expect(vi.mocked(buildWidgetAnswerContext)).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ws-1", widget_system_prompt: "Live instructions" }),
      "Where is Aureum?",
    );
    const [, options] = vi.mocked(fetch).mock.calls[0];
    const providerBody = JSON.parse(String(options?.body));
    expect(providerBody).toMatchObject({
      model: "gpt-4o-mini",
      stream: false,
      max_tokens: 500,
      messages: [
        { role: "system", content: "Live instructions plus workspace facts" },
        { role: "user", content: "Where is Aureum?" },
      ],
    });
    expect(providerBody.messages).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain("test-provider-key");
    expect(JSON.stringify(body)).not.toContain("Live instructions plus workspace facts");
  });

  it("rejects unauthenticated and cross-origin requests before any provider call", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const unauthenticated = await POST(request("Hello"));
    expect(unauthenticated.status).toBe(401);

    const foreignOrigin = await POST(request("Hello", { origin: "https://foreign.test" }));
    expect(foreignOrigin.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts one bounded website message and rejects extra channel input", async () => {
    const invalid = await POST(request("Hello", { body: JSON.stringify({ message: "Hello", channel: "whatsapp" }) }));
    expect(invalid.status).toBe(400);
    const oversized = await POST(request("x".repeat(2_001)));
    expect(oversized.status).toBe(400);
    const wrongType = await POST(request("Hello", { contentType: "text/plain" }));
    expect(wrongType.status).toBe(415);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects oversized, malformed, and originless requests before reading workspace data", async () => {
    const oversized = await POST(request("ignored", {
      body: JSON.stringify({ message: "x".repeat(9_000) }),
    }));
    expect(oversized.status).toBe(413);

    const malformed = await POST(request("ignored", { body: "{invalid" }));
    expect(malformed.status).toBe(400);

    const originless = await POST(new Request(`${origin}/api/studio/test-chat`, {
      method: "POST",
      headers: { Host: "dashboard.test", "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Hello" }),
    }));
    expect(originless.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports unavailable configuration and provider failures without a fake answer", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await POST(request("Hello"))).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();

    vi.stubEnv("OPENAI_API_KEY", "test-provider-key");
    vi.mocked(fetch).mockResolvedValueOnce(new Response("SECRET upstream response with credential", { status: 500 }));
    const providerFailure = await POST(request("Hello"));
    expect(providerFailure.status).toBe(502);
    const errorBody = await providerFailure.json();
    expect(errorBody).toMatchObject({ error: { code: "provider_failed" } });
    expect(JSON.stringify(errorBody)).not.toContain("SECRET upstream response");
    expect(JSON.stringify(errorBody)).not.toContain("test-provider-key");
  });
});
