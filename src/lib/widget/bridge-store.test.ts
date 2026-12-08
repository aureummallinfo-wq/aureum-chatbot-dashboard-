import { describe, expect, it, vi } from "vitest";
import { createSessionService } from "@/lib/sessions/service";
import { PLATFORM_CONTRACT_VERSION, CONSENT_VERSION } from "@/lib/platform/contract";
import type { ConversationStore } from "@/lib/sessions/contracts";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const widgetId = "22222222-2222-4222-8222-222222222222";

describe("canonical widget registration bridge", () => {
  it("writes trusted workspace context and Unassigned lead event in the same store call", async () => {
    const createConversation = vi.fn(async (input: Parameters<ConversationStore["createConversation"]>[0]) => ({
      id: input.id, channel: "website" as const, status: "active" as const, nextSequence: 1,
      createdAt: input.now.toISOString(), lastActivityAt: input.now.toISOString(),
      expiresAt: input.expiresAt.toISOString(), closedAt: null, agent: input.agent,
      widgetConversationId: widgetId,
    }));
    const service = createSessionService({
      store: { createConversation } as unknown as ConversationStore,
      answer: async () => { throw new Error("unused"); },
      token: () => "z".repeat(43),
    });
    const result = await service.createConversation({
      contractVersion: PLATFORM_CONTRACT_VERSION, channel: "website", name: "Visitor",
      phone: "03001234567", email: "", interest: "general",
      consent: { accepted: true, version: CONSENT_VERSION, acceptedAt: "2026-12-03T09:00:00.000Z" },
    }, {
      workspaceId, nonceHash: "a".repeat(64), fingerprint: "b".repeat(64),
      phoneHash: "c".repeat(64), rateKeyHash: null,
    });
    expect(result.widgetConversationId).toBe(widgetId);
    expect(createConversation).toHaveBeenCalledTimes(1);
    const input = createConversation.mock.calls[0][0];
    expect(input.widget?.workspaceId).toBe(workspaceId);
    expect(input.registrationEvent.envelope.eventType).toBe("lead.registered");
    expect(input.registrationEvent.envelope.payload).toMatchObject({
      chatbotWorkspaceId: workspaceId, registrationSource: "website_widget",
      assignmentState: "unassigned", leadState: "new",
      registration: { name: "Visitor", phone: "+923001234567", consent: { accepted: true } },
    });
  });
});


