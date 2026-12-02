import "server-only";

import { expectedDatabaseBoundaryFromEnvironment } from "@/lib/db/identity";
import { CHANNEL_RELEASE_STATE } from "@/lib/platform/contract";
import { RELIABILITY_LIMITS } from "@/lib/reliability/contracts";
import { ANALYTICS_CONTRACT_VERSION } from "@/lib/analytics/contracts";

export const ANALYTICS_WORKSPACE_VERSION = "aureum-analytics-workspace-2026-12-01.v1" as const;

export function getAnalyticsWorkspaceReadiness(environment: NodeJS.ProcessEnv = process.env) {
  let databaseConfigured = false;
  try {
    expectedDatabaseBoundaryFromEnvironment(environment);
    databaseConfigured = true;
  } catch {
    databaseConfigured = false;
  }
  return {
    workspaceVersion: ANALYTICS_WORKSPACE_VERSION,
    analyticsVersion: ANALYTICS_CONTRACT_VERSION,
    state: databaseConfigured ? "api_ready" as const : "activation_gated" as const,
    databaseConfigured,
    browserIdentityConfigured: false,
    liveAggregatesVisible: false,
    usageLedgerConfigured: false,
    verifiedPricingConfigured: false,
    costReportingAvailable: false,
    activeChannels: Object.entries(CHANNEL_RELEASE_STATE).filter(([, state]) => state === "active").map(([channel]) => channel),
    plannedChannels: Object.entries(CHANNEL_RELEASE_STATE).filter(([, state]) => state === "planned").map(([channel]) => channel),
    supportedWindows: [7, 30, 90] as const,
    limits: {
      conversationTurnConcurrency: RELIABILITY_LIMITS.conversationTurnConcurrency,
      modelConcurrency: RELIABILITY_LIMITS.modelConcurrency,
    },
  };
}
