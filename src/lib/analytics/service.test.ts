import { describe, expect, it, vi } from "vitest";
import type { AnalyticsAggregate, AnalyticsStore } from "@/lib/analytics/contracts";
import { createAnalyticsService } from "@/lib/analytics/service";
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

const aggregate: AnalyticsAggregate = {
  journey: { started: 12, registered: 10, qualified: null, callbackRequested: 2, siteVisitRequested: 1, crmSynchronized: 9 },
  usage: { assistantReplies: 30, model: 20, deterministic: 8, deterministicFallback: 2 },
  capacity: { operationRequests: 120, peakHourlyConversationStarts: 4, conversationTurnP95Ms: 850, activeSessions: 2 },
  channels: [
    { channel: "website", conversations: 12, messages: 60 },
    { channel: "whatsapp", conversations: 0, messages: 0 },
    { channel: "messenger", conversations: 0, messages: 0 },
    { channel: "instagram", conversations: 0, messages: 0 },
  ],
  agentVersions: [{ agentVersion: "sales.1", channel: "website", conversations: 12, messages: 60 }],
};

function createStore(): AnalyticsStore {
  return { aggregate: vi.fn(async () => aggregate) };
}

describe("analytics service", () => {
  it("returns bounded privacy-safe aggregates without inventing cost", async () => {
    const store = createStore();
    const service = createAnalyticsService({ store, now: () => new Date("2026-12-01T12:00:00.000Z") });
    const result = await service.overview(manager, { windowDays: "30" });

    expect(result.window).toEqual({
      days: 30,
      from: "2026-11-01T12:00:00.000Z",
      to: "2026-12-01T12:00:00.000Z",
    });
    expect(result.cost).toMatchObject({ state: "unavailable", totalMicros: null, costPerQualifiedLeadMicros: null });
    expect(result.outcomeCoverage).toEqual({ qualified: false, reason: "qualified_outcome_event_not_installed" });
    expect(result.privacy).toEqual({
      includesMessageContent: false,
      includesContactDetails: false,
      includesConversationIdentifiers: false,
      includesSessionTokens: false,
    });
    expect(store.aggregate).toHaveBeenCalledWith({
      from: new Date("2026-11-01T12:00:00.000Z"),
      to: new Date("2026-12-01T12:00:00.000Z"),
    });
  });

  it("denies roles without analytics.read", async () => {
    const store = createStore();
    await expect(createAnalyticsService({ store }).overview(editor, {})).rejects.toBeInstanceOf(StudioValidationError);
    expect(store.aggregate).not.toHaveBeenCalled();
  });

  it("rejects unapproved reporting windows", async () => {
    await expect(createAnalyticsService({ store: createStore() }).overview(manager, { windowDays: 365 }))
      .rejects.toMatchObject({ name: "ZodError" });
  });
});
