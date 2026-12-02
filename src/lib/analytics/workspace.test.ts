import { describe, expect, it } from "vitest";
import { getAnalyticsWorkspaceReadiness } from "@/lib/analytics/workspace";

const configuredEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_DATABASE_URL: "postgresql://runtime:secret@database.example.com/aureum_chatbot_staging?sslmode=require",
  CHATBOT_DATABASE_NAME: "aureum_chatbot_staging",
  CHATBOT_DATABASE_INSTANCE_ID: "55555555-5555-4555-8555-555555555555",
  CHATBOT_DATABASE_ENVIRONMENT: "staging",
  CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
};

describe("analytics workspace readiness", () => {
  it("keeps live aggregates locked even when the server database is configured", () => {
    expect(getAnalyticsWorkspaceReadiness(configuredEnvironment)).toMatchObject({
      state: "api_ready",
      databaseConfigured: true,
      browserIdentityConfigured: false,
      liveAggregatesVisible: false,
      usageLedgerConfigured: false,
      verifiedPricingConfigured: false,
      costReportingAvailable: false,
      activeChannels: ["website"],
      plannedChannels: ["whatsapp", "messenger", "instagram"],
      supportedWindows: [7, 30, 90],
      limits: { conversationTurnConcurrency: 20, modelConcurrency: 8 },
    });
  });

  it("reports activation gated without database identity", () => {
    expect(getAnalyticsWorkspaceReadiness({ NODE_ENV: "test" })).toMatchObject({
      state: "activation_gated",
      databaseConfigured: false,
      liveAggregatesVisible: false,
    });
  });
});
