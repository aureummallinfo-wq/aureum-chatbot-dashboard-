import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  ensureWidgetTablesOnce, getWorkspaceByPublicKey, getConversationMessages, storeMessage,
} from "@/lib/widget/db";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { claimWidgetTurn, verifiedWidgetSession } from "@/lib/widget/session-auth";
import { POST } from "./route";

vi.mock("@/lib/widget/db", () => ({
  ensureWidgetTablesOnce: vi.fn(),
  getWorkspaceByPublicKey: vi.fn(),
  getConversationMessages: vi.fn(),
  storeMessage: vi.fn(),
}));
vi.mock("@/lib/widget/chat-context", () => ({
  buildWidgetAnswerContext: vi.fn(),
  widgetModelFromEnvironment: vi.fn(),
}));
vi.mock("@/lib/widget/session-auth", () => ({
  claimWidgetTurn: vi.fn(),
  verifiedWidgetSession: vi.fn(),
  widgetBearer: (request: Request) => {
    const value = request.headers.get("authorization") ?? "";
    return /^Bearer [A-Za-z0-9_-]{43}$/.test(value) ? value.slice(7) : null;
  },
}));

const key = "pk_" + "a".repeat(32);
const token = "z".repeat(43);
const conversationId = "11111111-1111-4111-8111-111111111111";
const workspace = { id: "ws-1", widget_bot_name: "Aureum" };
const originalKey = process.env.OPENAI_API_KEY;
const originalOrigins = process.env.CHATBOT_ALLOWED_ORIGINS;

function request(overrides: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request("https://dashboard.example/api/widget/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://aureummall.info", Authorization: "Bearer " + token, ...headers },
    body: JSON.stringify({
      message: "Tell me about Aureum", conversationId, workspaceKey: key, ...overrides,
    }),
  });
}

function upstream() {
  return new Response(
    'data: {"choices":[{"delta":{"content":"Aureum reply"}}]}\n\ndata: [DONE]\n\n',
    { status: 200 },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.OPENAI_API_KEY = "provider-secret";
  process.env.CHATBOT_ALLOWED_ORIGINS = "https://aureummall.info";
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
  vi.mocked(getWorkspaceByPublicKey).mockResolvedValue(workspace as never);
  vi.mocked(verifiedWidgetSession).mockResolvedValue({
    id: conversationId, workspace_id: "ws-1", canonical_conversation_id: "canonical",
    chat_turn_count: 0, expires_at: new Date(Date.now() + 60_000),
  });
  vi.mocked(claimWidgetTurn).mockResolvedValue(true);
  vi.mocked(getConversationMessages).mockResolvedValue([]);
  vi.mocked(storeMessage).mockResolvedValue();
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({ systemPrompt: "Approved prompt" } as never);
  vi.mocked(widgetModelFromEnvironment).mockReturnValue("gpt-test");
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => upstream()));
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
  if (originalOrigins === undefined) delete process.env.CHATBOT_ALLOWED_ORIGINS;
  else process.env.CHATBOT_ALLOWED_ORIGINS = originalOrigins;
  vi.unstubAllGlobals();
});

describe("POST lead-bound widget chat", () => {
  it("rejects missing contact registration proof before any model call", async () => {
    const missing = await POST(request({}, { Authorization: "" }));
    expect(missing.status).toBe(401);
    vi.mocked(verifiedWidgetSession).mockResolvedValueOnce(null);
    const wrong = await POST(request());
    expect(wrong.status).toBe(401);
    expect(claimWidgetTurn).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("enforces the website origin and request size", async () => {
    expect((await POST(request({}, { Origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(request({}, { "Content-Type": "text/plain" }))).status).toBe(415);
    expect((await POST(request({ message: "x".repeat(4100) }))).status).toBe(413);
    expect(verifiedWidgetSession).not.toHaveBeenCalled();
  });

  it("denies old or over-limit conversations without model work", async () => {
    vi.mocked(verifiedWidgetSession).mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(401);
    vi.mocked(verifiedWidgetSession).mockResolvedValueOnce({
      id: conversationId, workspace_id: "ws-1", canonical_conversation_id: "canonical",
      chat_turn_count: 40, expires_at: new Date(Date.now() + 60_000),
    });
    expect((await POST(request())).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not claim a turn when provider configuration is missing", async () => {
    delete process.env.OPENAI_API_KEY;
    expect((await POST(request())).status).toBe(503);
    expect(claimWidgetTurn).not.toHaveBeenCalled();
    expect(storeMessage).not.toHaveBeenCalled();
  });

  it("claims a bounded turn before calling the provider", async () => {
    vi.mocked(claimWidgetTurn).mockResolvedValueOnce(false);
    const cooldown = await POST(request());
    expect(cooldown.status).toBe(429);
    expect((await cooldown.json()).error.code).toBe("cooldown");
    expect(cooldown.headers.get("Retry-After")).toBe("3");
    expect(fetch).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("upstream error", { status: 502 })));
    expect((await POST(request())).status).toBe(502);
    expect(claimWidgetTurn).toHaveBeenCalledTimes(2);
    expect(storeMessage).not.toHaveBeenCalled();
  });

  it("distinguishes a turn cap reached concurrently from the cooldown", async () => {
    vi.mocked(claimWidgetTurn).mockResolvedValueOnce(false);
    vi.mocked(verifiedWidgetSession).mockResolvedValueOnce({
      id: conversationId, workspace_id: "ws-1", canonical_conversation_id: "canonical",
      chat_turn_count: 39, expires_at: new Date(Date.now() + 60_000),
    }).mockResolvedValueOnce({
      id: conversationId, workspace_id: "ws-1", canonical_conversation_id: "canonical",
      chat_turn_count: 40, expires_at: new Date(Date.now() + 60_000),
    });
    const capped = await POST(request());
    expect(capped.status).toBe(429);
    expect((await capped.json()).error.code).toBe("turn_limit");
    expect(capped.headers.get("Retry-After")).toBeNull();
  });

  it("persists the visitor turn before streaming and assistant before done", async () => {
    const result = await POST(request());
    expect(result.status).toBe(200);
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe("https://aureummall.info");
    expect(storeMessage).toHaveBeenCalledWith(conversationId, "user", "Tell me about Aureum");
    const text = await result.text();
    expect(text).toContain('"type":"meta"');
    expect(text).toContain('"type":"token","token":"Aureum reply"');
    expect(text).toContain('"type":"done"');
    expect(storeMessage).toHaveBeenCalledWith(conversationId, "assistant", "Aureum reply");
    expect(storeMessage).toHaveBeenCalledTimes(2);
  });

  it("reports assistant persistence failure instead of signaling success", async () => {
    vi.mocked(storeMessage).mockResolvedValueOnce().mockRejectedValueOnce(new Error("db unavailable"));
    const result = await POST(request());
    expect(result.status).toBe(200);
    const text = await result.text();
    expect(text).toContain('"type":"error"');
    expect(text).not.toContain('"type":"done"');
  });
});
