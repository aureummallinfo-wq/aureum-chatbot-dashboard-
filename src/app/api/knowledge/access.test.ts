import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { PUT as updatePrompt } from "@/app/api/widget/system-prompt/route";
import { POST as uploadKnowledge } from "@/app/api/knowledge/upload/route";
import { DELETE as deleteKnowledge } from "@/app/api/knowledge/documents/route";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { ensureKnowledgeTablesOnce } from "@/lib/knowledge/db";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));
vi.mock("@/lib/knowledge/db", () => ({
  ensureKnowledgeTablesOnce: vi.fn(),
  insertDocument: vi.fn(),
  insertChunks: vi.fn(),
  markDocumentError: vi.fn(),
  listDocuments: vi.fn(),
  deleteDocument: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    userId: "user-1", workspaceId: "ws-1", role: "member",
  } as never);
});

describe("dashboard configuration writes", () => {
  it.each([
    ["system prompt", updatePrompt, "PUT"],
    ["knowledge upload", uploadKnowledge, "POST"],
    ["knowledge delete", deleteKnowledge, "DELETE"],
  ])("denies current member role before %s mutation", async (_name, handler, method) => {
    const response = await handler(new Request("https://dashboard.example.com/api/config", { method }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Workspace admin access is required." });
    expect(ensureWidgetTablesOnce).not.toHaveBeenCalled();
    expect(ensureKnowledgeTablesOnce).not.toHaveBeenCalled();
  });

  it.each([
    ["system prompt", updatePrompt, "PUT"],
    ["knowledge upload", uploadKnowledge, "POST"],
    ["knowledge delete", deleteKnowledge, "DELETE"],
  ])("rejects cross-origin %s even for an owner", async (_name, handler, method) => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: "user-1", workspaceId: "ws-1", role: "owner",
    } as never);
    const response = await handler(new Request("https://dashboard.example.com/api/config", {
      method,
      headers: { origin: "https://sibling.example.com" },
    }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "This request origin is not allowed." });
    expect(ensureWidgetTablesOnce).not.toHaveBeenCalled();
    expect(ensureKnowledgeTablesOnce).not.toHaveBeenCalled();
  });

  it("requires a session before prompt mutation", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const response = await updatePrompt(new Request("https://dashboard.example.com/api/widget/system-prompt", { method: "PUT" }));
    expect(response.status).toBe(401);
  });
});
