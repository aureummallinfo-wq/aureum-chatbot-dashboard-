import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { buildWidgetAnswerContext, widgetAnswerAccepted, widgetKnowledgeFallback, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/chat-context", async () => {
  const { z } = await import("zod");
  return {
    buildWidgetAnswerContext: vi.fn(),
    widgetAnswerAccepted: vi.fn(() => true),
    widgetKnowledgeFallback: vi.fn(() => "I do not have a verified answer to that right now."),
    widgetModelFromEnvironment: vi.fn(() => "gpt-4o-mini"),
    WidgetLocaleSchema: z.enum(["en", "ur", "ur-Latn"]),
  };
});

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
  vi.mocked(widgetAnswerAccepted).mockReturnValue(true);
  vi.mocked(widgetKnowledgeFallback).mockReturnValue("I do not have a verified answer to that right now.");
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({
    systemPrompt: "Live instructions plus workspace facts",
    promptSource: "custom",
    knowledge: { status: "matched", matchedChunks: 2 },
    evidenceText: "Aureum is near the Ring Road Interchange.",
  });
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({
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
      answerMode: "model",
      locale: "en",
    });
    expect(body.elapsedMs).toEqual(expect.any(Number));
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("WHERE id = $1"), ["ws-1"]);
    expect(vi.mocked(buildWidgetAnswerContext)).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ws-1", widget_system_prompt: "Live instructions" }),
      "Where is Aureum?",
      "en",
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
    expect(body).not.toHaveProperty("evidenceText");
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
  it("accepts English, Urdu and Roman Urdu as explicit preview languages", async () => {
    for (const locale of ["ur", "ur-Latn"] as const) {
      const response = await POST(request("Where is Aureum?", {
        body: JSON.stringify({ message: "Where is Aureum?", locale }),
      }));
      expect(response.status).toBe(200);
      expect((await response.json()).locale).toBe(locale);
      expect(buildWidgetAnswerContext).toHaveBeenLastCalledWith(expect.objectContaining({ id: "ws-1" }), "Where is Aureum?", locale);
    }
  });

  it("rejects unsupported locale before looking up workspace or calling the provider", async () => {
    const response = await POST(request("Hello", { body: JSON.stringify({ message: "Hello", locale: "fr" }) }));
    expect(response.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns a localized knowledge gap without provider configuration or a provider request", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.mocked(buildWidgetAnswerContext).mockResolvedValueOnce({
      systemPrompt: "Do not expose", promptSource: "default",
      knowledge: { status: "none", matchedChunks: 0 }, evidenceText: "",
    });
    vi.mocked(widgetKnowledgeFallback).mockReturnValueOnce("Is sawal ka tasdeeq shuda jawab abhi mere paas nahin hai.");
    const response = await POST(request("Price?", { body: JSON.stringify({ message: "Price?", locale: "ur-Latn" }) }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      reply: "Is sawal ka tasdeeq shuda jawab abhi mere paas nahin hai.",
      answerMode: "knowledge_gap", locale: "ur-Latn", model: null,
      knowledge: { status: "none", matchedChunks: 0 },
    });
    expect(widgetKnowledgeFallback).toHaveBeenCalledWith("ur-Latn", "none");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("distinguishes unavailable knowledge from no match and never calls the provider", async () => {
    vi.mocked(buildWidgetAnswerContext).mockResolvedValueOnce({
      systemPrompt: "Do not expose", promptSource: "custom",
      knowledge: { status: "unavailable", matchedChunks: 0 }, evidenceText: "",
    });
    vi.mocked(widgetKnowledgeFallback).mockReturnValueOnce("معلومات ابھی دستیاب نہیں۔");
    const response = await POST(request("قیمت؟", { body: JSON.stringify({ message: "قیمت؟", locale: "ur" }) }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      reply: "معلومات ابھی دستیاب نہیں۔", answerMode: "knowledge_unavailable", locale: "ur", model: null,
    });
    expect(widgetKnowledgeFallback).toHaveBeenCalledWith("ur", "unavailable");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("replaces an unaccepted provider answer with the neutral fallback", async () => {
    vi.mocked(widgetAnswerAccepted).mockReturnValueOnce(false);
    const response = await POST(request("Where is Aureum?"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      reply: "I do not have a verified answer to that right now.", answerMode: "policy_fallback",
    });
    expect(widgetAnswerAccepted).toHaveBeenCalledWith("Aureum is near the Ring Road Interchange.", "Aureum is near the Ring Road Interchange.", "en");
    expect(widgetKnowledgeFallback).toHaveBeenCalledWith("en", "none");
  });

  it("bounds provider responses and does not relay oversized upstream output", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("x".repeat(128 * 1024 + 1), { status: 200 }));
    const response = await POST(request("Where is Aureum?"));
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toMatchObject({ error: { code: "provider_failed" } });
    expect(JSON.stringify(body)).not.toContain("x".repeat(100));
  });

});
