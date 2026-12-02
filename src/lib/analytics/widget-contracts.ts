import { z } from "zod";

export const WidgetAnalyticsWindowDaysSchema = z.union([
  z.literal(7),
  z.literal(30),
  z.literal(90),
]);
export type WidgetAnalyticsWindowDays = z.infer<typeof WidgetAnalyticsWindowDaysSchema>;

const CountSchema = z.number().int().nonnegative();
const DailyPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  conversationsStarted: CountSchema,
  visitorMessages: CountSchema,
  assistantReplies: CountSchema,
});

export const WidgetAnalyticsResponseSchema = z.object({
  window: z.object({
    days: WidgetAnalyticsWindowDaysSchema,
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    timeZone: z.literal("UTC"),
  }),
  generatedAt: z.iso.datetime(),
  summary: z.object({
    conversationsStarted: CountSchema,
    visitorMessages: CountSchema,
    assistantReplies: CountSchema,
    engagedStarted: CountSchema,
    answeredStarted: CountSchema,
  }),
  trend: z.array(DailyPointSchema).min(7).max(90),
  coverage: z.object({
    channel: z.literal("website"),
    lead: z.literal("unavailable"),
    crm: z.literal("unavailable"),
    cost: z.literal("unavailable"),
  }),
});
export type WidgetAnalyticsResponse = z.infer<typeof WidgetAnalyticsResponseSchema>;

export type WidgetAnalyticsAggregate = {
  conversationDays: Array<{
    day: string;
    conversationsStarted: number;
    engagedStarted: number;
    answeredStarted: number;
  }>;
  messageDays: Array<{
    day: string;
    visitorMessages: number;
    assistantReplies: number;
  }>;
};

export type WidgetAnalyticsStore = {
  aggregate(input: {
    workspaceId: string;
    from: Date;
    to: Date;
  }): Promise<WidgetAnalyticsAggregate>;
};
