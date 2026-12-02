import { describe, expect, it } from "vitest";
import { validateStagingEnvironment } from "@/lib/release/environment";

function validEnvironment(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    CHATBOT_DATABASE_URL: "postgresql://chatbot@database.example.com/chatbot?sslmode=require",
    CHATBOT_DATABASE_NAME: "chatbot",
    CHATBOT_DATABASE_INSTANCE_ID: "44444444-4444-4444-8444-444444444444",
    CHATBOT_DATABASE_ENVIRONMENT: "staging",
    CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
    CHATBOT_SERVER_ID: "aureum-central-api",
    CHATBOT_PUBLIC_BASE_URL: "https://chatbot-staging.aureummall.info",
    CHATBOT_DEPLOYMENT_ENVIRONMENT: "staging",
    CHATBOT_SERVER_REGION: "sin1",
    CHATBOT_INTERNAL_API_SECRET: "internal-secret-000000000000000000000001",
    CHATBOT_OPERATIONS_SECRET: "operations-secret-000000000000000000001",
    CRON_SECRET: "cron-secret-00000000000000000000000001",
    CRM_SYNC_URL: "https://crm.example.com/api/chatbot/events",
    CRM_SYNC_SECRET: "crm-secret-000000000000000000000000001",
    CHATBOT_ALLOWED_ORIGINS: "https://aureummall.info,https://www.aureummall.info",
    CHATBOT_ACTIVE_CHANNELS: "website",
    CHATBOT_SAFE_MODE: "true",
    OPENAI_API_KEY: "",
    OPENAI_MODEL: "",
  };
}

describe("Goal 08 staging environment gate", () => {
  it("accepts a complete safe-mode staging configuration", () => {
    expect(validateStagingEnvironment(validEnvironment())).toEqual({
      valid: true,
      missingKeys: [],
      invalidKeys: [],
    });
  });

  it("reports key names without returning secret values", () => {
    const environment = validEnvironment();
    delete environment.CRON_SECRET;
    environment.CRM_SYNC_URL = "http://crm.example.com/events";
    const report = validateStagingEnvironment(environment);
    expect(report).toMatchObject({
      valid: false,
      missingKeys: ["CRON_SECRET"],
      invalidKeys: ["CRM_SYNC_URL"],
    });
    expect(JSON.stringify(report)).not.toContain("password");
  });

  it("rejects reused operational secrets", () => {
    const environment = validEnvironment();
    environment.CRON_SECRET = environment.CHATBOT_OPERATIONS_SECRET;
    expect(validateStagingEnvironment(environment)).toMatchObject({
      valid: false,
      invalidKeys: ["CHATBOT_OPERATIONS_SECRET", "CRON_SECRET"],
    });
  });

  it("requires OpenAI key and model to be configured together", () => {
    const environment = validEnvironment();
    environment.OPENAI_API_KEY = "test-openai-key-not-a-real-secret";
    expect(validateStagingEnvironment(environment)).toMatchObject({
      valid: false,
      invalidKeys: ["OPENAI_MODEL"],
    });
  });

  it("rejects a direct CRM database credential", () => {
    const environment = validEnvironment();
    environment.CRM_DATABASE_URL = "postgresql://crm@database.example.com/crm?sslmode=require";
    expect(validateStagingEnvironment(environment)).toMatchObject({
      valid: false,
      invalidKeys: ["CRM_DATABASE_URL"],
    });
  });

  it("rejects server/database environment and database-name mismatches", () => {
    const environment = validEnvironment();
    environment.CHATBOT_DATABASE_NAME = "wrong_database";
    environment.CHATBOT_DATABASE_ENVIRONMENT = "production";
    expect(validateStagingEnvironment(environment)).toMatchObject({
      valid: false,
      invalidKeys: ["CHATBOT_DATABASE_ENVIRONMENT", "CHATBOT_DATABASE_NAME"],
    });
  });
});
