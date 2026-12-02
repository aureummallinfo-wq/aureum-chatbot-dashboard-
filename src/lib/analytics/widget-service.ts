import "server-only";
import {
  WidgetAnalyticsResponseSchema,
  type WidgetAnalyticsResponse,
  type WidgetAnalyticsStore,
  type WidgetAnalyticsWindowDays,
} from "./widget-contracts";

function utcDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * A reporting window contains the current UTC calendar day and the previous
 * 6, 29, or 89 days. The final day is partial; every SQL bound uses [from,to).
 */
export function widgetAnalyticsWindow(days: WidgetAnalyticsWindowDays, now: Date) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return { from, to: new Date(now) };
}

export function createWidgetAnalyticsService(options: {
  store: WidgetAnalyticsStore;
  now?: () => Date;
}) {
  const now = options.now ?? (() => new Date());
  return {
    async overview(workspaceId: string, days: WidgetAnalyticsWindowDays): Promise<WidgetAnalyticsResponse> {
      const generatedAt = now();
      const { from, to } = widgetAnalyticsWindow(days, generatedAt);
      const aggregate = await options.store.aggregate({ workspaceId, from, to });
      const conversations = new Map(aggregate.conversationDays.map((row) => [row.day, row]));
      const messages = new Map(aggregate.messageDays.map((row) => [row.day, row]));
      const trend = Array.from({ length: days }, (_, index) => {
        const day = new Date(from);
        day.setUTCDate(day.getUTCDate() + index);
        const date = utcDay(day);
        return {
          date,
          conversationsStarted: conversations.get(date)?.conversationsStarted ?? 0,
          visitorMessages: messages.get(date)?.visitorMessages ?? 0,
          assistantReplies: messages.get(date)?.assistantReplies ?? 0,
        };
      });
      return WidgetAnalyticsResponseSchema.parse({
        window: {
          days,
          from: from.toISOString(),
          to: to.toISOString(),
          timeZone: "UTC",
        },
        generatedAt: generatedAt.toISOString(),
        summary: {
          conversationsStarted: trend.reduce((sum, row) => sum + row.conversationsStarted, 0),
          visitorMessages: trend.reduce((sum, row) => sum + row.visitorMessages, 0),
          assistantReplies: trend.reduce((sum, row) => sum + row.assistantReplies, 0),
          engagedStarted: aggregate.conversationDays.reduce((sum, row) => sum + row.engagedStarted, 0),
          answeredStarted: aggregate.conversationDays.reduce((sum, row) => sum + row.answeredStarted, 0),
        },
        trend,
        coverage: {
          channel: "website",
          lead: "unavailable",
          crm: "unavailable",
          cost: "unavailable",
        },
      });
    },
  };
}
