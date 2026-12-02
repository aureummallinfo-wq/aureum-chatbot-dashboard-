import { describe, expect, it } from "vitest";
import { voiceConfigFromEnvironment, voiceProviderConfigured } from "@/lib/voice/config";

describe("voice environment contract", () => {
  it("defaults every voice capability to disabled and unselected", () => {
    const config = voiceConfigFromEnvironment({ NODE_ENV: "test" });
    expect(config).toMatchObject({
      VOICE_ENABLED: false,
      VOICE_PROVIDER: "unselected",
      VOICE_PROVIDER_ENDPOINT: null,
      VOICE_MONTHLY_TEST_BUDGET_PKR: 0,
      VOICE_RECORDING_MODE: "disabled",
      VOICE_TRANSCRIPT_STORAGE_MODE: "disabled",
    });
    expect(voiceProviderConfigured(config)).toBe(false);
  });

  it("requires HTTPS and a server secret before a provider is configured", () => {
    expect(() => voiceConfigFromEnvironment({
      NODE_ENV: "test",
      VOICE_PROVIDER: "managed_provider",
      VOICE_PROVIDER_ENDPOINT: "http://voice.example.com",
    })).toThrow();

    const config = voiceConfigFromEnvironment({
      NODE_ENV: "test",
      VOICE_PROVIDER: "managed_provider",
      VOICE_PROVIDER_ENDPOINT: "https://voice.example.com/v1",
      VOICE_PROVIDER_SECRET: "0123456789abcdefghijklmn",
    });
    expect(voiceProviderConfigured(config)).toBe(true);
  });

  it("accepts only E.164 test and callback numbers", () => {
    expect(() => voiceConfigFromEnvironment({ NODE_ENV: "test", VOICE_TEST_NUMBER_E164: "03001234567" })).toThrow();
    expect(voiceConfigFromEnvironment({ NODE_ENV: "test", VOICE_TEST_NUMBER_E164: "+923001234567" }).VOICE_TEST_NUMBER_E164)
      .toBe("+923001234567");
  });

  it("blocks recording or transcript retention without legal approval and disclosure", () => {
    expect(() => voiceConfigFromEnvironment({ NODE_ENV: "test", VOICE_RECORDING_MODE: "approved" })).toThrow();
    expect(() => voiceConfigFromEnvironment({ NODE_ENV: "test", VOICE_TRANSCRIPT_STORAGE_MODE: "approved" })).toThrow();
  });
});
