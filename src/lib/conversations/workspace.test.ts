import { describe, expect, it } from "vitest";
import { getConversationWorkspaceReadiness } from "@/lib/conversations/workspace";

const configuredEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_DATABASE_URL: "postgresql://runtime:secret@database.example.com/aureum_chatbot_staging?sslmode=require",
  CHATBOT_DATABASE_NAME: "aureum_chatbot_staging",
  CHATBOT_DATABASE_INSTANCE_ID: "55555555-5555-4555-8555-555555555555",
  CHATBOT_DATABASE_ENVIRONMENT: "staging",
  CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
  CRM_SYNC_URL: "https://crm.example.com/events",
  CRM_SYNC_SECRET: "0123456789abcdef",
};

describe("conversation workspace readiness", () => {
  it("keeps live browser data closed even when server dependencies are configured", () => {
    const readiness = getConversationWorkspaceReadiness(configuredEnvironment);
    expect(readiness).toMatchObject({
      state: "api_ready",
      databaseConfigured: true,
      crmConfigured: true,
      browserIdentityConfigured: false,
      liveDataVisible: false,
      activeChannels: ["website"],
      plannedChannels: ["whatsapp", "messenger", "instagram"],
      sessionIdleMinutes: 30,
      crmMaxAttempts: 8,
      replyMode: "ai_only",
    });
  });

  it("reports an activation gate without leaking configuration values", () => {
    const readiness = getConversationWorkspaceReadiness({ NODE_ENV: "test" });
    expect(readiness.state).toBe("activation_gated");
    expect(readiness.databaseConfigured).toBe(false);
    expect(readiness.crmConfigured).toBe(false);
    expect(JSON.stringify(readiness)).not.toContain("CHATBOT_DATABASE_URL");
    expect(JSON.stringify(readiness)).not.toContain("CRM_SYNC_SECRET");
  });
});
