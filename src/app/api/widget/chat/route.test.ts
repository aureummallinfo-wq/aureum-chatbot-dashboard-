import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  ensureWidgetTablesOnce, getWorkspaceByPublicKey, getConversation, getConversationMessages,
  createConversation, storeMessage,
} from "@/lib/widget/db";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { POST } from "./route";

vi.mock("@/lib/widget/db", () => ({
  ensureWidgetTablesOnce: vi.fn(),
  getWorkspaceByPublicKey: vi.fn(),
  getConversation: vi.fn(),
  getConversationMessages: vi.fn(),
  createConversation: vi.fn(),
  storeMessage: vi.fn(),
}));
vi.mock("@/lib/widget/chat-context", () => ({
  buildWidgetAnswerContext: vi.fn(),
  widgetModelFromEnvironment: vi.fn(),
}));

const key = "pk_" + "a".repeat(32);
const conversationId = "11111111-1111-4111-8111-111111111111";
const workspace = { id: "ws-1", widget_bot_name: "Aureum" };
const originalKey = process.env.OPENAI_API_KEY;

function request(overrides: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request("https://dashboard.example/api/widget/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({
      message: "Tell me about Aureum", conversationId: null, workspaceKey: key, visitorId: "v_visitor1",
      ...overrides,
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
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
  vi.mocked(getWorkspaceByPublicKey).mockResolvedValue(workspace as never);
  vi.mocked(getConversation).mockResolvedValue({
    id: conversationId, workspace_id: "ws-1", visitor_id: "v_visitor1",
  } as never);
  vi.mocked(getConversationMessages).mockResolvedValue([]);
  vi.mocked(createConversation).mockResolvedValue(conversationId);
  vi.mocked(storeMessage).mockResolvedValue();
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({ systemPrompt: "Approved prompt" } as never);
  vi.mocked(widgetModelFromEnvironment).mockReturnValue("gpt-test");
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => upstream()));
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
  vi.unstubAllGlobals();
});

describe("POST public widget chat", () => {
  it("rejects unsupported content types and oversized requests before database access", async () => {
    const invalid = await POST(request({}, { "Content-Type": "text/plain" }));
    expect(invalid.status).toBe(415);
    const oversized = await POST(request({ message: "x".repeat(4100) }));
    expect(oversized.status).toBe(413);
    expect(getWorkspaceByPublicKey).not.toHaveBeenCalled();
  });

  it("does not let a visitor resume another visitor's conversation", async () => {
    const result = await POST(request({ conversationId, visitorId: "v_other" }));
    expect(result.status).toBe(404);
    expect(await result.json()).toEqual({
      error: { code: "conversation_not_found", message: "Conversation not found." },
    });
    expect(getConversation).toHaveBeenCalledWith(conversationId, "ws-1");
    expect(getConversationMessages).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not create a conversation when provider configuration is missing", async () => {
    delete process.env.OPENAI_API_KEY;
    const result = await POST(request());
    expect(result.status).toBe(503);
    expect(createConversation).not.toHaveBeenCalled();
    expect(storeMessage).not.toHaveBeenCalled();
  });

  it("does not create a conversation when the provider rejects a request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("upstream error", { status: 502 })));
    const result = await POST(request());
    expect(result.status).toBe(502);
    expect(createConversation).not.toHaveBeenCalled();
  });

  it("persists the visitor turn before streaming and the assistant turn before done", async () => {
    const result = await POST(request());
    expect(result.status).toBe(200);
    expect(storeMessage).toHaveBeenCalledWith(conversationId, "user", "Tell me about Aureum");
    const text = await result.text();
    expect(text).toContain('"type":"meta"');
    expect(text).toContain('"type":"token","token":"Aureum reply"');
    expect(text).toContain('"type":"done"');
    expect(storeMessage).toHaveBeenCalledWith(conversationId, "assistant", "Aureum reply");
    expect(createConversation).toHaveBeenCalledWith("ws-1", "v_visitor1");
    expect(storeMessage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(storeMessage).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(storeMessage).mock.invocationCallOrder[1]);
  });

  it("reports assistant persistence failure in the stream instead of signaling success", async () => {
    vi.mocked(storeMessage).mockResolvedValueOnce().mockRejectedValueOnce(new Error("db unavailable"));
    const result = await POST(request());
    expect(result.status).toBe(200);
    const text = await result.text();
    expect(text).toContain('"type":"error"');
    expect(text).not.toContain('"type":"done"');
  });
});
