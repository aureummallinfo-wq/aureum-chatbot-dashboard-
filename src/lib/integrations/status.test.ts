import { describe, expect, it } from "vitest";
import { getIntegrationStatus } from "./status";

describe("dashboard integration status", () => {
  it("treats inactive optional providers as setup or disabled, without a false outage", async () => {
    const result = await getIntegrationStatus({
      environment: { NODE_ENV: "test" },
      now: () => new Date("2026-12-02T12:00:00.000Z"),
    });
    expect(result.checkedAt).toBe("2026-12-02T12:00:00.000Z");
    expect(result.providers.map(({ id, state, active }) => ({ id, state, active }))).toEqual([
      { id: "openai", state: "needs_setup", active: false },
      { id: "dify", state: "disabled", active: false },
      { id: "dify-knowledge", state: "disabled", active: false },
      { id: "voice", state: "disabled", active: false },
    ]);
    expect(result.providers.flatMap((provider) => provider.requirements).every((requirement) =>
      typeof requirement.envVar === "string" && typeof requirement.configured === "boolean",
    )).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/CHATBOT_INTERNAL_API_SECRET|CRON_SECRET|RETELL_API_KEY/i);
  });

  it("reports presence separately from reachability and never returns secret values or private endpoints", async () => {
    const environment = {
      NODE_ENV: "test" as const,
      OPENAI_API_KEY: "sk-private-openai-value",
      OPENAI_MODEL: "gpt-example",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "https://private-dify.example.test/v1",
      DIFY_AUREUM_APP_API_KEY: "private-dify-app-key",
      DIFY_KNOWLEDGE_API_KEY: "private-dify-knowledge-key",
      DIFY_AUREUM_DATASET_ID: "11111111-1111-4111-8111-111111111111",
      VOICE_ENABLED: "true",
      VOICE_PROVIDER: "retell",
      VOICE_PROVIDER_ENDPOINT: "https://private-voice.example.test",
      VOICE_PROVIDER_SECRET: "private-voice-secret-long-enough",
      VOICE_LEGAL_APPROVAL_ID: "APPROVAL-123",
      VOICE_DISCLOSURE_VERSION: "DISCLOSURE-123",
      VOICE_TEST_NUMBER_E164: "+923001234567",
      VOICE_MONTHLY_TEST_BUDGET_PKR: "1000",
      VOICE_BACKUP_CALLBACK_E164: "+923001234568",
      CHATBOT_INTERNAL_API_SECRET: "internal-platform-secret",
    };
    const result = await getIntegrationStatus({
      environment,
      difyEngine: async () => ({
        state: "online", enabled: true, configured: true, reachable: true,
        code: "ready", latencyMs: 12, endpoint: environment.DIFY_INTERNAL_BASE_URL,
        checkedAt: "2026-12-02T12:00:00.000Z",
      }),
      voiceReadiness: (() => ({ state: "nonproduction_ready" })) as never,
    });
    expect(result.providers.map(({ id, state, active }) => ({ id, state, active }))).toEqual([
      { id: "openai", state: "configured", active: true },
      { id: "dify", state: "online", active: true },
      { id: "dify-knowledge", state: "configured", active: true },
      { id: "voice", state: "nonproduction_ready", active: true },
    ]);
    expect(result.providers[0].detail).toContain("not been verified");
    const payload = JSON.stringify(result);
    for (const value of [
      environment.OPENAI_API_KEY, environment.DIFY_AUREUM_APP_API_KEY,
      environment.DIFY_KNOWLEDGE_API_KEY, environment.VOICE_PROVIDER_SECRET,
      environment.DIFY_INTERNAL_BASE_URL, environment.VOICE_PROVIDER_ENDPOINT,
      environment.CHATBOT_INTERNAL_API_SECRET,
    ]) expect(payload).not.toContain(value);
    expect(payload).not.toContain("CHATBOT_INTERNAL_API_SECRET");
  });

  it("marks a failed enabled Dify status probe offline without failing other providers", async () => {
    const result = await getIntegrationStatus({
      environment: { NODE_ENV: "test", DIFY_ENABLED: "true" },
      difyEngine: async () => { throw new Error("private connection failure"); },
    });
    expect(result.providers.find((provider) => provider.id === "dify")).toMatchObject({
      state: "offline", active: true,
    });
    expect(result.providers.find((provider) => provider.id === "dify-knowledge")).toMatchObject({
      state: "needs_setup", active: false,
    });
    expect(JSON.stringify(result)).not.toContain("private connection failure");
  });
  it("marks partially configured optional knowledge as needing attention", async () => {
    const result = await getIntegrationStatus({
      environment: { NODE_ENV: "test", DIFY_ENABLED: "true", DIFY_KNOWLEDGE_API_KEY: "partial-secret" },
      difyEngine: async () => { throw new Error("offline"); },
    });
    expect(result.providers.find((provider) => provider.id === "dify-knowledge")).toMatchObject({
      state: "needs_setup", active: true,
    });
  });
});
