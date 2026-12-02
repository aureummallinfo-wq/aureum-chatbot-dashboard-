import { z } from "zod";
import { ChannelSchema } from "@/lib/platform/contract";

export const ANALYTICS_CONTRACT_VERSION = "aureum-analytics-2026-12-01.v1" as const;

export const AnalyticsFilterSchema = z.object({
  windowDays: z.coerce.number().int().refine((value) => [7, 30, 90].includes(value), "Window must be 7, 30, or 90 days.").default(30),
});
export type AnalyticsFilter = z.infer<typeof AnalyticsFilterSchema>;

export const ChannelAnalyticsSchema = z.object({
  channel: ChannelSchema,
  conversations: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
});

export const AgentVersionAnalyticsSchema = z.object({
  agentVersion: z.string().min(3).max(80),
  channel: ChannelSchema,
  conversations: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
});

export const AnalyticsAggregateSchema = z.object({
  journey: z.object({
    started: z.number().int().nonnegative(),
    registered: z.number().int().nonnegative(),
    qualified: z.null(),
    callbackRequested: z.number().int().nonnegative(),
    siteVisitRequested: z.number().int().nonnegative(),
    crmSynchronized: z.number().int().nonnegative(),
  }),
  usage: z.object({
    assistantReplies: z.number().int().nonnegative(),
    model: z.number().int().nonnegative(),
    deterministic: z.number().int().nonnegative(),
    deterministicFallback: z.number().int().nonnegative(),
  }),
  capacity: z.object({
    operationRequests: z.number().int().nonnegative(),
    peakHourlyConversationStarts: z.number().int().nonnegative(),
    conversationTurnP95Ms: z.number().int().nonnegative().nullable(),
    activeSessions: z.number().int().nonnegative(),
  }),
  channels: z.array(ChannelAnalyticsSchema).length(4),
  agentVersions: z.array(AgentVersionAnalyticsSchema).max(50),
});
export type AnalyticsAggregate = z.infer<typeof AnalyticsAggregateSchema>;

export const AnalyticsOverviewSchema = AnalyticsAggregateSchema.extend({
  analyticsVersion: z.literal(ANALYTICS_CONTRACT_VERSION),
  generatedAt: z.iso.datetime(),
  window: z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]), from: z.iso.datetime(), to: z.iso.datetime() }),
  outcomeCoverage: z.object({ qualified: z.literal(false), reason: z.literal("qualified_outcome_event_not_installed") }),
  cost: z.object({
    state: z.literal("unavailable"),
    currency: z.literal("PKR"),
    totalMicros: z.null(),
    costPerQualifiedLeadMicros: z.null(),
    reason: z.literal("verified_usage_and_pricing_ledger_not_installed"),
  }),
  limits: z.object({
    conversationTurnConcurrency: z.number().int().positive(),
    modelConcurrency: z.number().int().positive(),
  }),
  privacy: z.object({
    includesMessageContent: z.literal(false),
    includesContactDetails: z.literal(false),
    includesConversationIdentifiers: z.literal(false),
    includesSessionTokens: z.literal(false),
  }),
});
export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;

export type AnalyticsStore = {
  aggregate(input: { from: Date; to: Date }): Promise<AnalyticsAggregate>;
};
