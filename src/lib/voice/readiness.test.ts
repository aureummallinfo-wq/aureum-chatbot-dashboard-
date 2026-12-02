import { describe, expect, it } from "vitest";
import { getVoiceReadiness } from "@/lib/voice/readiness";

const readyEnvironment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  VOICE_ENABLED: "true",
  VOICE_PROVIDER: "managed_provider",
  VOICE_PROVIDER_ENDPOINT: "https://voice.example.com/v1",
  VOICE_PROVIDER_SECRET: "0123456789abcdefghijklmn",
  VOICE_LEGAL_APPROVAL_ID: "LEGAL-2026-001",
  VOICE_DISCLOSURE_VERSION: "VOICE-DISCLOSURE-V1",
  VOICE_TEST_NUMBER_E164: "+923001234567",
  VOICE_BACKUP_CALLBACK_E164: "+923225551121",
  VOICE_MONTHLY_TEST_BUDGET_PKR: "10000",
  VOICE_RECORDING_MODE: "disabled",
  VOICE_TRANSCRIPT_STORAGE_MODE: "disabled",
};

describe("voice readiness", () => {
  it("is safely disabled with every adapter planned by default", () => {
    const result = getVoiceReadiness({ NODE_ENV: "test" }, () => new Date("2026-12-01T10:00:00.000Z"));
    expect(result.state).toBe("disabled");
    expect(Object.values(result.adapters).every((state) => state === "planned")).toBe(true);
    expect(result.media).toMatchObject({ recording: "disabled", transcriptStorage: "disabled" });
    expect(result.runtime.liveHumanTakeover).toBe(false);
  });

  it("reports explicit blockers when enablement is requested prematurely", () => {
    const result = getVoiceReadiness({ NODE_ENV: "test", VOICE_ENABLED: "true" });
    expect(result.state).toBe("activation_gated");
    expect(result.activationBlockers).toEqual(expect.arrayContaining([
      "Select and configure a server-side voice provider.",
      "Record legal and consent approval.",
      "Set a bounded non-production call budget.",
    ]));
  });

  it("fails closed into an activation gate for invalid configuration", () => {
    const result = getVoiceReadiness({
      NODE_ENV: "test",
      VOICE_ENABLED: "true",
      VOICE_PROVIDER: "unsupported-provider",
    });
    expect(result).toMatchObject({ state: "activation_gated", enabled: false, configurationValid: false });
    expect(result.activationBlockers[0]).toBe("Correct invalid voice configuration before activation.");
  });

  it("reaches only non-production readiness after every server gate passes", () => {
    const result = getVoiceReadiness(readyEnvironment, () => new Date("2026-12-01T10:00:00.000Z"));
    expect(result).toMatchObject({
      state: "nonproduction_ready",
      enabled: true,
      provider: { selected: true, kind: "managed_provider", configured: true },
      gates: {
        legalApproval: true,
        disclosure: true,
        testNumber: true,
        testBudget: true,
        backupRouting: true,
        browserIdentity: false,
      },
      adapters: {
        web_voice: "nonproduction_ready",
        callback_request: "nonproduction_ready",
        inbound_phone: "nonproduction_ready",
        outbound_follow_up: "planned",
        sip_gateway: "planned",
      },
    });
    expect(result.activationBlockers).toEqual(["Connect approved browser identity before staff controls are enabled."]);
  });

  it("never returns provider secrets, test numbers, callback numbers, or budget values", () => {
    const serialized = JSON.stringify(getVoiceReadiness(readyEnvironment));
    expect(serialized).not.toContain(readyEnvironment.VOICE_PROVIDER_SECRET);
    expect(serialized).not.toContain(readyEnvironment.VOICE_TEST_NUMBER_E164);
    expect(serialized).not.toContain(readyEnvironment.VOICE_BACKUP_CALLBACK_E164);
    expect(serialized).not.toContain(readyEnvironment.VOICE_MONTHLY_TEST_BUDGET_PKR);
  });
});
