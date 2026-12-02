import { describe, expect, it, vi } from "vitest";
import type { ConversationControlItem, ConversationControlStore } from "@/lib/conversations/contracts";
import { createConversationControlService } from "@/lib/conversations/service";
import type { StudioPrincipal } from "@/lib/studio/contracts";
import { StudioValidationError } from "@/lib/studio/service";

const manager: StudioPrincipal = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "manager@example.com",
  displayName: "AI Manager",
  role: "ai_manager",
  status: "active",
};

const editor: StudioPrincipal = {
  ...manager,
  id: "22222222-2222-4222-8222-222222222222",
  email: "editor@example.com",
  displayName: "Content Editor",
  role: "content_editor",
};

const item: ConversationControlItem = {
  id: "33333333-3333-4333-8333-333333333333",
  channel: "website",
  status: "active",
  messageCount: 4,
  createdAt: "2026-12-01T08:00:00.000Z",
  lastActivityAt: "2026-12-01T08:05:00.000Z",
  lastMessageAt: "2026-12-01T08:05:00.000Z",
  expiresAt: "2026-12-01T08:35:00.000Z",
  closedAt: null,
  agent: {
    environment: "staging",
    channel: "website",
    agentId: null,
    agentSlug: "aureum-default",
    versionId: null,
    version: "local.1",
    checksum: "a".repeat(64),
    generation: 1,
  },
  crmSync: { status: "pending", attempts: 1, lastErrorCode: null },
};

function store(): ConversationControlStore {
  return {
    summary: vi.fn(async () => ({
      total: 1,
      messages: 4,
      byStatus: { active: 1, expired: 0, closed: 0 },
      byChannel: { website: 1, whatsapp: 0, messenger: 0, instagram: 0 },
      crm: { pending: 1, processing: 0, succeeded: 0, dead: 0 },
    })),
    list: vi.fn(async () => [item]),
  };
}

describe("conversation control service", () => {
  it("returns only the privacy-minimized operations contract", async () => {
    const repository = store();
    const service = createConversationControlService({
      store: repository,
      now: () => new Date("2026-12-01T09:00:00.000Z"),
    });

    const result = await service.list(manager, { channel: "website", status: "active", limit: "10" });

    expect(result.generatedAt).toBe("2026-12-01T09:00:00.000Z");
    expect(result.filter).toEqual({ channel: "website", status: "active", limit: 10 });
    expect(result.privacy).toEqual({
      includesMessageContent: false,
      includesContactDetails: false,
      includesSessionTokens: false,
    });
    expect(result.conversations[0]).toEqual(item);
    expect(Object.keys(result.conversations[0] ?? {})).not.toEqual(expect.arrayContaining([
      "phone", "email", "sessionToken", "messageContent",
    ]));
    expect(repository.list).toHaveBeenCalledWith(result.filter);
  });

  it("denies a Studio role without conversations.read", async () => {
    const repository = store();
    await expect(createConversationControlService({ store: repository }).list(editor, {}))
      .rejects.toBeInstanceOf(StudioValidationError);
    expect(repository.summary).not.toHaveBeenCalled();
    expect(repository.list).not.toHaveBeenCalled();
  });

  it("rejects filters beyond the bounded page size", async () => {
    await expect(createConversationControlService({ store: store() }).list(manager, { limit: 101 }))
      .rejects.toMatchObject({ name: "ZodError" });
  });
});
