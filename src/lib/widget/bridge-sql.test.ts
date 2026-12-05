import { describe, expect, it, vi } from "vitest";
import { createPostgresConversationStore } from "@/lib/sessions/neon-store";
import { WidgetRegistrationRateLimitError } from "./lead-registration";

describe("atomic widget registration SQL", () => {
  it("inserts canonical conversation, CRM outbox, and widget link in one statement with bounded admission", async () => {
    const query = vi.fn().mockResolvedValue([]);
    const store = createPostgresConversationStore({ query } as never);
    const id = "11111111-1111-4111-8111-111111111111";
    const now = new Date("2026-12-03T09:00:00.000Z");
    await expect(store.createConversation({
      id, channel: "website", sessionTokenHash: "a".repeat(64), now,
      expiresAt: new Date(now.getTime() + 30 * 60_000),
      agent: {
        environment: "staging", channel: "website",
        agentId: "22222222-2222-4222-8222-222222222222", agentSlug: "test-agent",
        versionId: "33333333-3333-4333-8333-333333333333", version: "1",
        checksum: "a".repeat(64), generation: 1,
      },
      registrationEvent: {
        outboxId: "44444444-4444-4444-8444-444444444444",
        envelope: {
          contractVersion: "aureum-platform-contract-2026-11-26.v1",
          eventId: "55555555-5555-4555-8555-555555555555",
          eventType: "lead.registered", occurredAt: now.toISOString(),
          correlationId: id, conversationId: id, channel: "website", sequence: 1,
          idempotencyKey: "website:lead:" + id, payload: { chatbotWorkspaceId: "66666666-6666-4666-8666-666666666666" },
        },
      },
      widget: {
        workspaceId: "66666666-6666-4666-8666-666666666666",
        nonceHash: "b".repeat(64), fingerprint: "c".repeat(64),
        phoneHash: "d".repeat(64), rateKeyHash: null,
      },
    })).rejects.toBeInstanceOf(WidgetRegistrationRateLimitError);
    const [sql, params] = query.mock.calls[0];
    expect(query).toHaveBeenCalledTimes(1);
    expect(sql).toContain("created_conversation AS");
    expect(sql).toContain("created_outbox AS");
    expect(sql).toContain("created_widget AS");
    expect(sql).toContain("FROM created_conversation conversation CROSS JOIN created_outbox");
    expect(sql).toContain("registration_nonce_hash");
    expect(sql).toContain("registration_phone_hash");
    expect(sql).toContain("registration_rate_hash");
    expect(params[17]).toBe("66666666-6666-4666-8666-666666666666");
    expect(params[18]).toBe("b".repeat(64));
  });
});


