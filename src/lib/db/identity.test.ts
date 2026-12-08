import { describe, expect, it, vi } from "vitest";
import type { SqlExecutor } from "@/lib/db/neon";
import {
  DatabaseBoundaryError,
  databaseNameFromUrl,
  expectedDatabaseBoundaryFromEnvironment,
  verifyDatabaseBoundary,
} from "@/lib/db/identity";

const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_DATABASE_URL: "postgresql://runtime@database.example.com/aureum_chatbot_staging?sslmode=require",
  CHATBOT_DATABASE_NAME: "aureum_chatbot_staging",
  CHATBOT_DATABASE_INSTANCE_ID: "44444444-4444-4444-8444-444444444444",
  CHATBOT_DATABASE_ENVIRONMENT: "staging",
  CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
};

function identityRow(overrides: Record<string, unknown> = {}) {
  return {
    platform_id: "aureum-chatbot-central",
    database_instance_id: "44444444-4444-4444-8444-444444444444",
    database_purpose: "chatbot",
    environment: "staging",
    schema_version: 12,
    database_name: "aureum_chatbot_staging",
    connected_database: "aureum_chatbot_staging",
    connected_role: "chatbot_runtime",
    ...overrides,
  };
}

describe("Goal 10 Chatbot Database identity boundary", () => {
  it("extracts and validates the URL database name", () => {
    expect(databaseNameFromUrl(environment.CHATBOT_DATABASE_URL!)).toBe("aureum_chatbot_staging");
    expect(expectedDatabaseBoundaryFromEnvironment(environment).databaseName).toBe("aureum_chatbot_staging");
  });

  it("accepts the dedicated database identity and runtime role", async () => {
    const query = vi.fn(async () => [identityRow()]);
    const identity = await verifyDatabaseBoundary({ query } satisfies SqlExecutor, environment);
    expect(identity.databasePurpose).toBe("chatbot");
    expect(identity.schemaVersion).toBe(12);
    expect(query).toHaveBeenCalledOnce();
  });

  it.each([
    ["database_instance_mismatch", { database_instance_id: "55555555-5555-4555-8555-555555555555" }],
    ["database_environment_mismatch", { environment: "production" }],
    ["database_name_mismatch", { connected_database: "aureum_crm" }],
    ["database_runtime_role_mismatch", { connected_role: "database_owner" }],
  ])("fails closed with %s", async (code, overrides) => {
    await expect(verifyDatabaseBoundary(
      { query: async () => [identityRow(overrides)] },
      environment,
    )).rejects.toMatchObject({ name: "DatabaseBoundaryError", code });
  });

  it("rejects a URL/name mismatch before connecting", () => {
    expect(() => expectedDatabaseBoundaryFromEnvironment({
      ...environment,
      CHATBOT_DATABASE_NAME: "different_database",
    })).toThrowError(DatabaseBoundaryError);
  });
});

