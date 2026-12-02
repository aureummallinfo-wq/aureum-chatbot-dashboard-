import { describe, expect, it, vi } from "vitest";
import { createWidgetAnalyticsService, widgetAnalyticsWindow } from "./widget-service";
import type { WidgetAnalyticsStore } from "./widget-contracts";

describe("widget analytics service", () => {
  it("uses UTC calendar days and zero fills every day in a partial current-day window", async () => {
    const aggregate = vi.fn<WidgetAnalyticsStore["aggregate"]>().mockResolvedValue({
      conversationDays: [
        { day: "2026-11-26", conversationsStarted: 2, engagedStarted: 1, answeredStarted: 1 },
        { day: "2026-12-02", conversationsStarted: 1, engagedStarted: 1, answeredStarted: 0 },
      ],
      messageDays: [
        { day: "2026-12-01", visitorMessages: 4, assistantReplies: 3 },
        { day: "2026-12-02", visitorMessages: 1, assistantReplies: 2 },
      ],
    });
    const service = createWidgetAnalyticsService({
      store: { aggregate },
      now: () => new Date("2026-12-02T00:30:00.000Z"),
    });
    const result = await service.overview("ws-current", 7);

    expect(aggregate).toHaveBeenCalledWith({
      workspaceId: "ws-current",
      from: new Date("2026-11-26T00:00:00.000Z"),
      to: new Date("2026-12-02T00:30:00.000Z"),
    });
    expect(result.window).toEqual({
      days: 7,
      from: "2026-11-26T00:00:00.000Z",
      to: "2026-12-02T00:30:00.000Z",
      timeZone: "UTC",
    });
    expect(result.summary).toEqual({
      conversationsStarted: 3,
      visitorMessages: 5,
      assistantReplies: 5,
      engagedStarted: 2,
      answeredStarted: 1,
    });
    expect(result.trend).toHaveLength(7);
    expect(result.trend[0]).toEqual({
      date: "2026-11-26", conversationsStarted: 2, visitorMessages: 0, assistantReplies: 0,
    });
    expect(result.trend[1]).toEqual({
      date: "2026-11-27", conversationsStarted: 0, visitorMessages: 0, assistantReplies: 0,
    });
    expect(result.trend[5]).toEqual({
      date: "2026-12-01", conversationsStarted: 0, visitorMessages: 4, assistantReplies: 3,
    });
    expect(result.coverage).toEqual({
      channel: "website", lead: "unavailable", crm: "unavailable", cost: "unavailable",
    });
    expect(JSON.stringify(result)).not.toMatch(/content|visitorId|conversationId|email|phone/i);
  });

  it("keeps the 30 and 90 day windows on UTC dates across month boundaries", async () => {
    const now = new Date("2026-03-01T00:01:00.000Z");
    expect(widgetAnalyticsWindow(30, now).from.toISOString()).toBe("2026-01-31T00:00:00.000Z");
    const aggregate = vi.fn<WidgetAnalyticsStore["aggregate"]>().mockResolvedValue({
      conversationDays: [], messageDays: [],
    });
    const result = await createWidgetAnalyticsService({
      store: { aggregate }, now: () => now,
    }).overview("ws-current", 90);
    expect(result.window.from).toBe("2025-12-02T00:00:00.000Z");
    expect(result.window.to).toBe("2026-03-01T00:01:00.000Z");
    expect(result.trend).toHaveLength(90);
    expect(result.trend[0].date).toBe("2025-12-02");
    expect(result.trend.at(-1)?.date).toBe("2026-03-01");
    expect(result.summary.visitorMessages).toBe(0);
  });
});
