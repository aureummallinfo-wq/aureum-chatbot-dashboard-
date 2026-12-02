import { describe, expect, it } from "vitest";
import { DifyConfigurationError, difyConfigFromEnvironment } from "@/lib/dify/config";

const datasetId = "123e4567-e89b-42d3-a456-426614174000";

describe("Dify server configuration", () => {
  it("defaults to a disabled and unconfigured runtime", () => {
    expect(difyConfigFromEnvironment({ NODE_ENV: "test" })).toEqual({
      enabled: false,
      baseUrl: null,
      appApiKey: null,
      knowledgeApiKey: null,
      datasetId: null,
    });
  });

  it("accepts local HTTP only for development and test", () => {
    const config = difyConfigFromEnvironment({
      NODE_ENV: "test",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
      DIFY_AUREUM_APP_API_KEY: "app-secret-key",
      DIFY_KNOWLEDGE_API_KEY: "knowledge-secret-key",
      DIFY_AUREUM_DATASET_ID: datasetId,
    });

    expect(config.enabled).toBe(true);
    expect(config.baseUrl).toBe("http://127.0.0.1:3100/v1");
    expect(config.datasetId).toBe(datasetId);
  });

  it("rejects non-loopback development HTTP", () => {
    expect(() => difyConfigFromEnvironment({
      NODE_ENV: "development",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "http://10.0.0.8:3100/v1",
      DIFY_AUREUM_APP_API_KEY: "app-secret-key",
    })).toThrowError(expect.objectContaining({ code: "dify_loopback_required" }));
  });

  it("requires HTTPS in production even for loopback", () => {
    expect(() => difyConfigFromEnvironment({
      NODE_ENV: "production",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
      DIFY_AUREUM_APP_API_KEY: "app-secret-key",
    })).toThrowError(expect.objectContaining({ code: "dify_https_required" }));
  });

  it("accepts an HTTPS production service endpoint", () => {
    expect(difyConfigFromEnvironment({
      NODE_ENV: "production",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "https://dify-internal.aureummall.info/v1",
      DIFY_AUREUM_APP_API_KEY: "app-secret-key",
    }).baseUrl).toBe("https://dify-internal.aureummall.info/v1");
  });

  it("rejects any NEXT_PUBLIC Dify value", () => {
    expect(() => difyConfigFromEnvironment({
      NODE_ENV: "test",
      NEXT_PUBLIC_DIFY_AUREUM_APP_API_KEY: "leaked-secret",
    })).toThrowError(expect.objectContaining({ code: "dify_public_secret_forbidden" }));
  });

  it("requires knowledge credentials and dataset ID as a pair", () => {
    expect(() => difyConfigFromEnvironment({
      NODE_ENV: "test",
      DIFY_KNOWLEDGE_API_KEY: "knowledge-secret-key",
    })).toThrowError(expect.objectContaining({ code: "dify_knowledge_incomplete" }));
  });

  it("does not include a secret value in configuration errors", () => {
    const secret = "sensitive-value-that-must-not-leak";
    try {
      difyConfigFromEnvironment({
        NODE_ENV: "test",
        DIFY_ENABLED: "true",
        DIFY_INTERNAL_BASE_URL: "invalid-url",
        DIFY_AUREUM_APP_API_KEY: secret,
      });
      throw new Error("Expected a configuration error.");
    } catch (error) {
      expect(error).toBeInstanceOf(DifyConfigurationError);
      expect(String(error)).not.toContain(secret);
    }
  });
});
