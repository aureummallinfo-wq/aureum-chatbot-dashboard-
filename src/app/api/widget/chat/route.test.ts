import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { runConversationTurn } from "@/lib/reliability/runtime";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { createSessionService } from "@/lib/sessions/service";
import { getWorkspaceByPublicKey } from "@/lib/widget/db";
import { claimWidgetTurn, verifiedWidgetSession } from "@/lib/widget/session-auth";
import { createWidgetAnswerService } from "@/lib/widget/widget-answer-service";
import { POST } from "./route";

vi.mock("@/lib/widget/db", () => ({
  ensureWidgetTablesOnce: vi.fn(),
  getWorkspaceByPublicKey: vi.fn(),
}));
vi.mock("@/lib/widget/session-auth", () => ({
  claimWidgetTurn: vi.fn(),
  verifiedWidgetSession: vi.fn(),
  widgetBearer: (request: Request) => {
    const value = request.headers.get("authorization") ?? "";
    return /^Bearer [A-Za-z0-9_-]{43}$/.test(value) ? value.slice(7) : null;
  },
  widgetTurnFingerprint: () => "fp_test",
  WIDGET_TURN_LIMIT: 40,
}));
vi.mock("@/lib/sessions/neon-store", () => ({
  getConversationStore: vi.fn(),
}));
vi.mock("@/lib/widget/widget-answer-service", () => ({
  createWidgetAnswerService: vi.fn(),
}));
vi.mock("@/lib/sessions/service", () => ({
  createSessionService: vi.fn(),
  SessionClosedError: class extends Error {},
  SessionExpiredError: class extends Error {},
  SessionNotFoundError: class extends Error {},
  TurnIdempotencyConflictError: class extends Error {},
  TurnInProgressError: class extends Error {},
}));
vi.mock("@/lib/reliability/runtime", () => ({
  runConversationTurn: vi.fn(),
}));
vi.mock("@/lib/knowledge/db", () => ({
  ensureKnowledgeTablesOnce: vi.fn(),
  searchChunks: vi.fn(() => []),
}));

const key = "pk_" + "a".repeat(32);
const token = "z".repeat(43);
const conversationId = "11111111-1111-4111-8111-111111111111";
const turnId = "22222222-2222-4222-8222-222222222222";
const workspace = {
  id: "ws-1",
  name: "Aureum Mall's Workspace",
  widget_bot_name: "Aureum",
  widget_system_prompt: "Test prompt",
  widget_allowed_origins: ["https://aureummall.info"],
};
const originalOrigins = process.env.CHATBOT_ALLOWED_ORIGINS;
const conversationStore = { name: "test-conversation-store" };
const answerService = vi.fn();
const processTurn = vi.fn();

function request(overrides: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request("https://dashboard.example/api/widget/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://aureummall.info", Authorization: "Bearer " + token, ...headers },
    body: JSON.stringify({
      message: "Tell me about Aureum", conversationId, turnId, workspaceKey: key, ...overrides,
    }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.CHATBOT_ALLOWED_ORIGINS = "https://aureummall.info";
  vi.mocked(getWorkspaceByPublicKey).mockResolvedValue(workspace as never);
  vi.mocked(verifiedWidgetSession).mockResolvedValue({
    id: conversationId, workspace_id: "ws-1", canonical_conversation_id: "canonical",
    chat_turn_count: 0, expires_at: new Date(Date.now() + 60_000),
  });
  vi.mocked(claimWidgetTurn).mockResolvedValue("claimed");
  vi.mocked(getConversationStore).mockReturnValue(conversationStore as never);
  vi.mocked(createWidgetAnswerService).mockReturnValue(answerService as never);
  vi.mocked(createSessionService).mockReturnValue({ processTurn } as never);
  vi.mocked(runConversationTurn).mockImplementation((task) => task());
  processTurn.mockResolvedValue({
    turnId,
    answer: { reply: { message: "A grounded workspace answer." } },
    replayed: false,
  });
});

afterEach(() => {
  if (originalOrigins === undefined) delete process.env.CHATBOT_ALLOWED_ORIGINS;
  else process.env.CHATBOT_ALLOWED_ORIGINS = originalOrigins;
});

describe("POST widget chat", () => {
  it("processes an admitted turn through the session service and widget answer service", async () => {
    const result = await POST(request());
    const body = await result.json();

    expect(result.status).toBe(200);
    expect(claimWidgetTurn).toHaveBeenCalledWith({
      workspaceId: workspace.id,
      conversationId,
      sessionToken: token,
      turnId,
      requestFingerprint: "fp_test",
    });
    expect(createWidgetAnswerService).toHaveBeenCalledWith({
      id: workspace.id,
      name: workspace.name,
      widget_bot_name: workspace.widget_bot_name,
      widget_system_prompt: workspace.widget_system_prompt,
    });
    expect(createSessionService).toHaveBeenCalledWith({
      store: conversationStore,
      answer: answerService,
    });
    expect(processTurn).toHaveBeenCalledWith({
      conversationId: "canonical",
      sessionToken: token,
      request: {
        turnId,
        message: "Tell me about Aureum",
        offerHumanFollowUp: true,
      },
    });
    expect(body).toMatchObject({
      conversationId,
      turnId,
      message: "A grounded workspace answer.",
      replayed: false,
      remainingTurns: 39,
    });
  });

  it("rejects missing session token", async () => {
    const missing = await POST(request({}, { Authorization: "" }));
    expect(missing.status).toBe(401);
    expect(claimWidgetTurn).not.toHaveBeenCalled();
  });

  it("rejects unverified session", async () => {
    vi.mocked(verifiedWidgetSession).mockResolvedValueOnce(null);
    const result = await POST(request());
    expect(result.status).toBe(401);
  });

  it("enforces origin", async () => {
    expect((await POST(request({}, { Origin: "https://evil.example" }))).status).toBe(403);
  });

  it("rejects cooldown admission", async () => {
    vi.mocked(claimWidgetTurn).mockResolvedValueOnce("cooldown");
    const result = await POST(request());
    expect(result.status).toBe(429);
    expect((await result.json()).error.code).toBe("cooldown");
    expect(result.headers.get("Retry-After")).toBe("3");
  });

  it("rejects turn limit", async () => {
    vi.mocked(claimWidgetTurn).mockResolvedValueOnce("limit");
    const result = await POST(request());
    expect(result.status).toBe(429);
    expect((await result.json()).error.code).toBe("turn_limit");
  });

  it("rejects idempotency conflict", async () => {
    vi.mocked(claimWidgetTurn).mockResolvedValueOnce("conflict");
    const result = await POST(request());
    expect(result.status).toBe(409);
  });
});

