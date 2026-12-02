import { RELIABILITY_LIMITS } from "@/lib/reliability/contracts";
import { roleHasPermission, type StudioPrincipal } from "@/lib/studio/contracts";
import { StudioValidationError } from "@/lib/studio/service";
import {
  ANALYTICS_CONTRACT_VERSION,
  AnalyticsFilterSchema,
  AnalyticsOverviewSchema,
  type AnalyticsStore,
} from "@/lib/analytics/contracts";

export function createAnalyticsService(options: { store: AnalyticsStore; now?: () => Date }) {
  const now = options.now ?? (() => new Date());
  return {
    async overview(actor: StudioPrincipal, rawFilter: unknown) {
      if (!roleHasPermission(actor.role, "analytics.read")) throw new StudioValidationError("permission_denied");
      const filter = AnalyticsFilterSchema.parse(rawFilter);
      const to = now();
      const from = new Date(to.getTime() - filter.windowDays * 86_400_000);
      const aggregate = await options.store.aggregate({ from, to });
      return AnalyticsOverviewSchema.parse({
        analyticsVersion: ANALYTICS_CONTRACT_VERSION,
        generatedAt: to.toISOString(),
        window: { days: filter.windowDays, from: from.toISOString(), to: to.toISOString() },
        ...aggregate,
        outcomeCoverage: { qualified: false, reason: "qualified_outcome_event_not_installed" },
        cost: {
          state: "unavailable",
          currency: "PKR",
          totalMicros: null,
          costPerQualifiedLeadMicros: null,
          reason: "verified_usage_and_pricing_ledger_not_installed",
        },
        limits: {
          conversationTurnConcurrency: RELIABILITY_LIMITS.conversationTurnConcurrency,
          modelConcurrency: RELIABILITY_LIMITS.modelConcurrency,
        },
        privacy: {
          includesMessageContent: false,
          includesContactDetails: false,
          includesConversationIdentifiers: false,
          includesSessionTokens: false,
        },
      });
    },
  };
}
